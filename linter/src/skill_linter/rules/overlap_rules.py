"""Catalog-level 3-stage skill activation-overlap detector.

Stage 1 (Candidate Recall):
  Embed each skill's Stage-1 activation metadata (`name` + `description`) via an
  EmbeddingProvider (default: `openai/text-embedding-3-small`), cached by content hash,
  and pair with cheap lexical overlap so exact tool/domain collisions are never missed.
  Select the top-k candidate neighbors per skill and deduplicate unordered pairs.

Stage 2 (Pairwise Adjudication):
  For each candidate pair, invoke an OverlapJudge (cached by order-independent pair hash)
  to classify as `disjoint`, `boundary_ambiguous`, or `redundant`, and emit 1-3 concrete
  borderline prompts when overlapping.

Stage 3 (Empirical Routing Probe — optional, enabled by default):
  For pairs flagged by Stage 2 with borderline prompts, run those prompts against a
  minimal skill-routing prompt (listing the competing pair + top distractors) to verify
  whether an agent actually confuses or co-activates both skills. Suppresses false
  positives where the router cleanly separates every borderline prompt.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
import hashlib
import math
from pathlib import Path
import re
from typing import Sequence

from skill_linter.config import CheckConfig
from skill_linter.llm.cache import (
    OverlapCache,
    build_embedding_cache_key,
    build_overlap_pair_cache_key,
    build_routing_probe_cache_key,
)
from skill_linter.llm.port import EmbeddingProvider, OverlapJudge
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.overlap import (
    OverlapJudgment,
    OverlapSummary,
    OverlapVerdict,
    RoutingProbeResult,
)
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument

OVERLAP_RULE_ID = "llm-activation-overlap"

OVERLAP_RULE_META: dict[str, RuleMeta] = {
    OVERLAP_RULE_ID: RuleMeta(
        id=OVERLAP_RULE_ID,
        default_severity=Severity.WARN,
        description=(
            "Catalog: skill activation descriptions should have clear boundaries without "
            "ambiguous or redundant trigger overlap."
        ),
        max_severity=Severity.WARN,
    )
}

_TOKEN_RE = re.compile(r"[a-z0-9]+")
_STOPWORDS: frozenset[str] = frozenset(
    {
        "a",
        "an",
        "and",
        "any",
        "apply",
        "are",
        "as",
        "at",
        "be",
        "by",
        "for",
        "from",
        "in",
        "into",
        "is",
        "it",
        "not",
        "of",
        "on",
        "only",
        "or",
        "skill",
        "skills",
        "that",
        "the",
        "this",
        "to",
        "use",
        "when",
        "with",
    }
)

OVERLAP_JUDGE_SYSTEM_PROMPT = (
    "You are evaluating two Agent Skill activation descriptions (Stage-1 metadata only: name and description).\n"
    "An AI coding agent chooses which skill(s) to load solely from these descriptions.\n\n"
    "Classify the activation boundary between Skill A and Skill B:\n"
    "- 'disjoint': their trigger conditions are clearly separated (including explicit 'not for X' exclusions), "
    "or they address different tasks even if they share a broad domain.\n"
    "- 'boundary_ambiguous': realistic user requests exist where an agent would hesitate between A and B "
    "or accidentally trigger the wrong one because boundaries or precedence are unclear.\n"
    "- 'redundant': one skill's trigger space largely subsumes or duplicates the other.\n\n"
    "Calibration:\n"
    "- Default to 'disjoint' when descriptions already draw a workable boundary.\n"
    "- Respect negative scope clauses (e.g., 'not for code', 'not for unrelated code changes').\n"
    "- Only flag 'boundary_ambiguous' or 'redundant' when you can write at least one concrete, realistic "
    "user prompt where routing is genuinely unclear or duplicated.\n"
    "- When flagging, suggest a concise description edit (tightening trigger wording or adding a 'not for X' clause)."
)

ROUTING_PROBE_SYSTEM_PROMPT = (
    "You are an Agent Skill router. Given a user request and a list of available skills "
    "(name + description), select the exact skill name(s) that should activate for this request.\n"
    "Rules:\n"
    "- Select only skills whose description genuinely matches the user request.\n"
    "- Set ambiguous=true if two or more skills plausibly compete for this request without a clear winner "
    "or clear precedence.\n"
    "- Be concise and deterministic."
)


@dataclass(frozen=True)
class SkillMetadataView:
    """Stage-1 activation metadata extracted from a valid SkillDocument."""

    folder: str
    name: str
    description: str
    activation_text: str
    content_hash: str
    tokens: frozenset[str]


@dataclass(frozen=True)
class CandidatePair:
    """Unordered candidate pair produced by Stage-1 recall."""

    left: SkillMetadataView
    right: SkillMetadataView
    cosine_similarity: float | None
    lexical_similarity: float


def _extract_metadata_views(skills: Sequence[SkillDocument]) -> list[SkillMetadataView]:
    views: list[SkillMetadataView] = []
    for skill in sorted(skills, key=lambda s: s.folder):
        if not skill.is_valid_yaml:
            continue
        name = skill.get_str("name") or skill.folder
        description = skill.get_str("description")
        if not description:
            continue
        activation_text = f"{name}: {description}"
        content_hash = hashlib.sha256(activation_text.encode("utf-8")).hexdigest()
        tokens = frozenset(t for t in _TOKEN_RE.findall(activation_text.lower()) if t not in _STOPWORDS and len(t) > 1)
        views.append(
            SkillMetadataView(
                folder=skill.folder,
                name=name,
                description=description,
                activation_text=activation_text,
                content_hash=content_hash,
                tokens=tokens,
            )
        )
    return views


def cosine_similarity(vec_a: Sequence[float], vec_b: Sequence[float]) -> float:
    """Compute cosine similarity between two dense vectors (0.0 if degenerate)."""
    if len(vec_a) != len(vec_b) or not vec_a:
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def lexical_overlap(tokens_a: frozenset[str], tokens_b: frozenset[str]) -> float:
    """Compute Szymkiewicz-Simpson overlap coefficient over non-stopword tokens.

    Using overlap coefficient (`|A ∩ B| / min(|A|, |B|)`) catches broad-vs-narrow
    containment (e.g. a narrow skill whose terms are a subset of a broader skill)
    better than Jaccard similarity.
    """
    if not tokens_a or not tokens_b:
        return 0.0
    return len(tokens_a & tokens_b) / min(len(tokens_a), len(tokens_b))


async def _embed_views(
    views: Sequence[SkillMetadataView],
    embedder: EmbeddingProvider,
    *,
    embedding_model: str,
    cache: OverlapCache | None,
) -> dict[str, tuple[float, ...]]:
    vectors: dict[str, tuple[float, ...]] = {}
    missing_views: list[SkillMetadataView] = []
    missing_keys: list[str] = []

    for view in views:
        cache_key = build_embedding_cache_key(
            text=view.activation_text,
            embedding_model=embedding_model,
        )
        cached = cache.get_embedding(cache_key) if cache is not None else None
        if cached is not None:
            vectors[view.folder] = cached
        else:
            missing_views.append(view)
            missing_keys.append(cache_key)

    if missing_views:
        computed = await embedder.embed([v.activation_text for v in missing_views])
        if len(computed) != len(missing_views):
            raise RuntimeError(
                f"EmbeddingProvider returned {len(computed)} vectors for {len(missing_views)} skills."
            )
        for view, key, vector in zip(missing_views, missing_keys, computed):
            vectors[view.folder] = vector
            if cache is not None:
                cache.put_embedding(key, vector)

    return vectors


def select_candidate_pairs(
    views: Sequence[SkillMetadataView],
    vectors: dict[str, tuple[float, ...]] | None,
    *,
    top_k: int,
    min_cosine: float,
    min_lexical: float,
) -> list[CandidatePair]:
    """Stage 1: Select deduplicated unordered candidate pairs via top-k embedding + lexical recall."""
    n = len(views)
    if n < 2:
        return []

    by_pair: dict[tuple[str, str], CandidatePair] = {}

    for i, view_i in enumerate(views):
        emb_neighbors: list[tuple[float, int]] = []
        lex_neighbors: list[tuple[float, int]] = []

        for j, view_j in enumerate(views):
            if i == j:
                continue
            lex = lexical_overlap(view_i.tokens, view_j.tokens)
            if lex >= min_lexical:
                lex_neighbors.append((lex, j))
            if vectors is not None and view_i.folder in vectors and view_j.folder in vectors:
                cos = cosine_similarity(vectors[view_i.folder], vectors[view_j.folder])
                if cos >= min_cosine:
                    emb_neighbors.append((cos, j))

        emb_neighbors.sort(key=lambda item: (-item[0], views[item[1]].folder))
        lex_neighbors.sort(key=lambda item: (-item[0], views[item[1]].folder))

        selected_indices = {j for _, j in emb_neighbors[:top_k]} | {j for _, j in lex_neighbors[:top_k]}

        for j in selected_indices:
            left, right = (view_i, views[j]) if view_i.folder < views[j].folder else (views[j], view_i)
            pair_id = (left.folder, right.folder)
            if pair_id in by_pair:
                continue
            cos_val: float | None = None
            if vectors is not None and left.folder in vectors and right.folder in vectors:
                cos_val = cosine_similarity(vectors[left.folder], vectors[right.folder])
            lex_val = lexical_overlap(left.tokens, right.tokens)
            by_pair[pair_id] = CandidatePair(
                left=left,
                right=right,
                cosine_similarity=cos_val,
                lexical_similarity=lex_val,
            )

    return sorted(
        by_pair.values(),
        key=lambda p: (
            -(p.cosine_similarity if p.cosine_similarity is not None else -1.0),
            -p.lexical_similarity,
            p.left.folder,
            p.right.folder,
        ),
    )


def build_pair_user_prompt(pair: CandidatePair) -> str:
    return (
        f"Skill A:\n"
        f"- folder: {pair.left.folder}\n"
        f"- name: {pair.left.name}\n"
        f"- description: {pair.left.description}\n\n"
        f"Skill B:\n"
        f"- folder: {pair.right.folder}\n"
        f"- name: {pair.right.name}\n"
        f"- description: {pair.right.description}"
    )


def build_routing_probe_user_prompt(
    prompt: str,
    candidates: Sequence[SkillMetadataView],
) -> str:
    lines = ["Available skills:"]
    for view in sorted(candidates, key=lambda v: v.name):
        lines.append(f"- {view.name}: {view.description}")
    lines.append("")
    lines.append(f"User request: {prompt}")
    return "\n".join(lines)


def _routing_candidates_for_pair(
    pair: CandidatePair,
    all_views: Sequence[SkillMetadataView],
    vectors: dict[str, tuple[float, ...]] | None,
    *,
    max_distractors: int = 3,
) -> list[SkillMetadataView]:
    """Build a compact routing menu: the competing pair plus up to `max_distractors` closest skills."""
    others = [v for v in all_views if v.folder not in (pair.left.folder, pair.right.folder)]
    if not others:
        return [pair.left, pair.right]

    def _score(v: SkillMetadataView) -> tuple[float, str]:
        if vectors is not None and v.folder in vectors:
            sim_l = cosine_similarity(vectors[pair.left.folder], vectors[v.folder])
            sim_r = cosine_similarity(vectors[pair.right.folder], vectors[v.folder])
            return (-max(sim_l, sim_r), v.folder)
        lex = max(lexical_overlap(pair.left.tokens, v.tokens), lexical_overlap(pair.right.tokens, v.tokens))
        return (-lex, v.folder)

    distractors = sorted(others, key=_score)[:max_distractors]
    return [pair.left, pair.right, *distractors]


def _probe_confirms_overlap(
    pair: CandidatePair,
    probes: Sequence[RoutingProbeResult],
) -> bool:
    """Return True if at least one probe confirms confusion or co-activation between the pair."""
    pair_names = {pair.left.name, pair.right.name, pair.left.folder, pair.right.folder}
    for probe in probes:
        matched = {s for s in probe.selected_skills if s in pair_names}
        if len(matched) >= 2:
            return True
        if probe.ambiguous and len(matched) >= 1:
            return True
    return False


def _format_overlap_diagnostic(
    pair: CandidatePair,
    judgment: OverlapJudgment,
    probes: Sequence[RoutingProbeResult],
) -> Diagnostic:
    parts = [
        f"activation overlap ({judgment.verdict.value}) with '{pair.right.name}': {judgment.reason}"
    ]
    if judgment.borderline_prompts:
        parts.append(f"example prompt: \"{judgment.borderline_prompts[0]}\"")
    if probes:
        confirmed = sum(
            1 for p in probes if _probe_confirms_overlap(pair, [p])
        )
        parts.append(f"routing probe confirmed {confirmed}/{len(probes)} prompt(s)")
    if judgment.suggestion:
        parts.append(f"suggestion: {judgment.suggestion}")

    return Diagnostic(
        rule=OVERLAP_RULE_ID,
        severity=Severity.WARN,
        message=" — ".join(parts),
        skill=pair.left.folder,
        file=f"{pair.left.folder}/SKILL.md",
    )


async def evaluate_activation_overlap_with_summary(
    skills: Sequence[SkillDocument],
    config: CheckConfig,
    judge: OverlapJudge,
    *,
    embedder: EmbeddingProvider | None = None,
    cache_dir: Path | None = None,
) -> tuple[list[Diagnostic], OverlapSummary | None]:
    """Run the 3-stage activation overlap funnel and return diagnostics plus an execution summary."""
    meta = OVERLAP_RULE_META[OVERLAP_RULE_ID]
    if config.effective_severity(OVERLAP_RULE_ID, meta.default_severity) is Severity.OFF:
        return [], None

    views = _extract_metadata_views(skills)
    if len(views) < 2:
        return [], None

    cache = OverlapCache(cache_dir) if cache_dir is not None else None
    vectors: dict[str, tuple[float, ...]] | None = None
    if embedder is not None:
        vectors = await _embed_views(
            views,
            embedder,
            embedding_model=config.llm.embedding_model,
            cache=cache,
        )

    candidates = select_candidate_pairs(
        views,
        vectors,
        top_k=config.llm.overlap_top_k,
        min_cosine=config.llm.overlap_min_similarity,
        min_lexical=config.llm.overlap_lexical_threshold,
    )
    embedding_model = config.llm.embedding_model if embedder is not None else None
    if not candidates:
        return [], OverlapSummary(
            skills_evaluated=len(views),
            embedding_model=embedding_model,
            candidate_pairs=0,
            routing_probes=0,
            flagged_pairs=0,
        )

    semaphore = asyncio.Semaphore(config.llm.max_concurrency)

    async def _evaluate_pair(pair: CandidatePair) -> tuple[Diagnostic | None, int]:
        pair_key = build_overlap_pair_cache_key(
            skill_a_key=pair.left.content_hash,
            skill_b_key=pair.right.content_hash,
            system_prompt=OVERLAP_JUDGE_SYSTEM_PROMPT,
            model=config.llm.model,
            reasoning_effort=config.llm.reasoning_effort,
            temperature=config.llm.temperature,
        )
        judgment = cache.get_pair_judgment(pair_key) if cache is not None else None
        if judgment is None:
            async with semaphore:
                judgment = await judge.judge_overlap(
                    OVERLAP_JUDGE_SYSTEM_PROMPT,
                    build_pair_user_prompt(pair),
                )
            if cache is not None:
                cache.put_pair_judgment(pair_key, judgment)

        if judgment.verdict is OverlapVerdict.DISJOINT:
            return None, 0

        probes: list[RoutingProbeResult] = []
        if config.llm.overlap_routing_probe and judgment.borderline_prompts:
            routing_menu = _routing_candidates_for_pair(pair, views, vectors)
            candidate_hashes = [v.content_hash for v in routing_menu]
            for prompt in judgment.borderline_prompts:
                probe_key = build_routing_probe_cache_key(
                    prompt=prompt,
                    candidate_keys=candidate_hashes,
                    system_prompt=ROUTING_PROBE_SYSTEM_PROMPT,
                    model=config.llm.model,
                    reasoning_effort=config.llm.reasoning_effort,
                    temperature=config.llm.temperature,
                )
                probe_res = cache.get_routing_probe(probe_key) if cache is not None else None
                if probe_res is None:
                    async with semaphore:
                        probe_res = await judge.probe_routing(
                            ROUTING_PROBE_SYSTEM_PROMPT,
                            build_routing_probe_user_prompt(prompt, routing_menu),
                        )
                    if cache is not None:
                        cache.put_routing_probe(probe_key, probe_res)
                probes.append(probe_res)

            # For boundary_ambiguous, suppress false positives when the router cleanly
            # separates every borderline prompt. Redundant pairs are always reported.
            if (
                judgment.verdict is OverlapVerdict.BOUNDARY_AMBIGUOUS
                and not _probe_confirms_overlap(pair, probes)
            ):
                return None, len(probes)

        return _format_overlap_diagnostic(pair, judgment, probes), len(probes)

    results = await asyncio.gather(*(_evaluate_pair(pair) for pair in candidates))
    diagnostics = [diag for diag, _ in results if diag is not None]
    total_probes = sum(probe_count for _, probe_count in results)
    summary = OverlapSummary(
        skills_evaluated=len(views),
        embedding_model=embedding_model,
        candidate_pairs=len(candidates),
        routing_probes=total_probes,
        flagged_pairs=len(diagnostics),
    )
    return diagnostics, summary


async def evaluate_activation_overlap(
    skills: Sequence[SkillDocument],
    config: CheckConfig,
    judge: OverlapJudge,
    *,
    embedder: EmbeddingProvider | None = None,
    cache_dir: Path | None = None,
) -> list[Diagnostic]:
    """Run the 3-stage activation overlap funnel across a catalog of skills."""
    diagnostics, _ = await evaluate_activation_overlap_with_summary(
        skills,
        config,
        judge,
        embedder=embedder,
        cache_dir=cache_dir,
    )
    return diagnostics
