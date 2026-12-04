"""Content-addressed disk cache for LLM semantic rule evaluations."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

from skill_linter.models.llm import LlmEvaluation, LlmFinding, LlmVerdict
from skill_linter.models.overlap import OverlapJudgment, OverlapVerdict, RoutingProbeResult
from skill_linter.models.skill import SkillDocument

CACHE_SCHEMA_VERSION = 1
DEFAULT_CACHE_DIR_NAME = ".skill-linter-cache"


def default_cache_dir(target: Path) -> Path:
    """Resolve the default cache directory at the nearest skill-linter.toml or repo root."""
    current = target.resolve()
    if current.is_file():
        current = current.parent
    for directory in (current, *current.parents):
        if (directory / "skill-linter.toml").is_file() or (directory / ".git").exists():
            return directory / DEFAULT_CACHE_DIR_NAME
    return current / DEFAULT_CACHE_DIR_NAME


def hash_skill_contents(skill: SkillDocument) -> str:
    """Compute a deterministic SHA-256 digest of SKILL.md and all bundled text/binary files."""
    digest = hashlib.sha256()
    digest.update(f"folder:{skill.folder}\n".encode("utf-8"))
    digest.update(b"SKILL.md\0")
    digest.update(skill.raw.encode("utf-8"))
    digest.update(b"\0")

    for rel_path in sorted(f for f in skill.files if f != "SKILL.md"):
        digest.update(rel_path.encode("utf-8"))
        digest.update(b"\0")
        file_path = skill.root / rel_path
        try:
            if file_path.is_file():
                digest.update(file_path.read_bytes())
        except OSError:
            digest.update(b"<unreadable>")
        digest.update(b"\0")

    return digest.hexdigest()


def build_cache_key(
    skill: SkillDocument,
    *,
    system_prompt: str,
    model: str,
    reasoning_effort: str | None,
    temperature: float,
) -> str:
    """Build a cache key covering skill contents, rubric prompt, and judge parameters."""
    payload = {
        "schema": CACHE_SCHEMA_VERSION,
        "skill_hash": hash_skill_contents(skill),
        "prompt_hash": hashlib.sha256(system_prompt.encode("utf-8")).hexdigest(),
        "model": model,
        "reasoning_effort": reasoning_effort,
        "temperature": temperature,
    }
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _serialize_evaluation(evaluation: LlmEvaluation) -> dict[str, Any]:
    return {
        "schema": CACHE_SCHEMA_VERSION,
        "findings": [
            {
                "rule_id": f.rule_id,
                "verdict": f.verdict.value,
                "reason": f.reason,
                "suggestion": f.suggestion,
                "line": f.line,
            }
            for f in evaluation.findings
        ],
    }


def _deserialize_evaluation(data: Any) -> LlmEvaluation | None:
    if not isinstance(data, dict) or data.get("schema") != CACHE_SCHEMA_VERSION:
        return None
    raw_findings = data.get("findings")
    if not isinstance(raw_findings, list):
        return None
    findings: list[LlmFinding] = []
    for item in raw_findings:
        if not isinstance(item, dict):
            return None
        try:
            findings.append(
                LlmFinding(
                    rule_id=str(item["rule_id"]),
                    verdict=LlmVerdict(str(item["verdict"])),
                    reason=str(item["reason"]),
                    suggestion=None if item.get("suggestion") is None else str(item["suggestion"]),
                    line=None if item.get("line") is None else int(item["line"]),
                )
            )
        except (KeyError, TypeError, ValueError):
            return None
    return LlmEvaluation(findings=tuple(findings))


class LlmResultCache:
    """File-per-key JSON cache for LlmEvaluation results."""

    def __init__(self, cache_dir: Path) -> None:
        self.cache_dir = cache_dir

    def _entry_path(self, key: str) -> Path:
        return self.cache_dir / f"{key}.json"

    def get(self, key: str) -> LlmEvaluation | None:
        path = self._entry_path(key)
        if not path.is_file():
            return None
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return None
        return _deserialize_evaluation(raw)

    def put(self, key: str, evaluation: LlmEvaluation) -> None:
        try:
            self.cache_dir.mkdir(parents=True, exist_ok=True)
            target = self._entry_path(key)
            tmp = target.with_suffix(".json.tmp")
            tmp.write_text(
                json.dumps(_serialize_evaluation(evaluation), indent=2, sort_keys=True),
                encoding="utf-8",
            )
            tmp.replace(target)
        except OSError:
            return


def build_embedding_cache_key(*, text: str, embedding_model: str) -> str:
    """Build a content-addressed cache key for one skill's Stage-1 embedding."""
    payload = {
        "schema": CACHE_SCHEMA_VERSION,
        "kind": "embedding",
        "embedding_model": embedding_model,
        "text_hash": hashlib.sha256(text.encode("utf-8")).hexdigest(),
    }
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def build_overlap_pair_cache_key(
    *,
    skill_a_key: str,
    skill_b_key: str,
    system_prompt: str,
    model: str,
    reasoning_effort: str | None,
    temperature: float,
) -> str:
    """Build an order-independent cache key for a Stage-2 pairwise overlap judgment."""
    ordered_pair = sorted([skill_a_key, skill_b_key])
    payload = {
        "schema": CACHE_SCHEMA_VERSION,
        "kind": "overlap_pair",
        "pair": ordered_pair,
        "prompt_hash": hashlib.sha256(system_prompt.encode("utf-8")).hexdigest(),
        "model": model,
        "reasoning_effort": reasoning_effort,
        "temperature": temperature,
    }
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def build_routing_probe_cache_key(
    *,
    prompt: str,
    candidate_keys: list[str],
    system_prompt: str,
    model: str,
    reasoning_effort: str | None,
    temperature: float,
) -> str:
    """Build a cache key for a Stage-3 empirical routing probe."""
    payload = {
        "schema": CACHE_SCHEMA_VERSION,
        "kind": "routing_probe",
        "prompt_hash": hashlib.sha256(prompt.encode("utf-8")).hexdigest(),
        "candidates": sorted(candidate_keys),
        "system_prompt_hash": hashlib.sha256(system_prompt.encode("utf-8")).hexdigest(),
        "model": model,
        "reasoning_effort": reasoning_effort,
        "temperature": temperature,
    }
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


class OverlapCache:
    """File-per-key JSON cache for embeddings, pairwise overlap judgments, and routing probes."""

    def __init__(self, cache_dir: Path) -> None:
        self.cache_dir = cache_dir

    def _read_json(self, subdir: str, key: str) -> Any | None:
        path = self.cache_dir / subdir / f"{key}.json"
        if not path.is_file():
            return None
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return None

    def _write_json(self, subdir: str, key: str, payload: dict[str, Any]) -> None:
        try:
            folder = self.cache_dir / subdir
            folder.mkdir(parents=True, exist_ok=True)
            target = folder / f"{key}.json"
            tmp = target.with_suffix(".json.tmp")
            tmp.write_text(json.dumps(payload, indent=2, sort_keys=True), encoding="utf-8")
            tmp.replace(target)
        except OSError:
            return

    def get_embedding(self, key: str) -> tuple[float, ...] | None:
        raw = self._read_json("embeddings", key)
        if not isinstance(raw, dict) or raw.get("schema") != CACHE_SCHEMA_VERSION:
            return None
        vec = raw.get("vector")
        if not isinstance(vec, list) or not vec:
            return None
        try:
            return tuple(float(x) for x in vec)
        except (TypeError, ValueError):
            return None

    def put_embedding(self, key: str, vector: tuple[float, ...]) -> None:
        self._write_json(
            "embeddings",
            key,
            {"schema": CACHE_SCHEMA_VERSION, "vector": list(vector)},
        )

    def get_pair_judgment(self, key: str) -> OverlapJudgment | None:
        raw = self._read_json("overlap-pairs", key)
        if not isinstance(raw, dict) or raw.get("schema") != CACHE_SCHEMA_VERSION:
            return None
        try:
            prompts = raw.get("borderline_prompts", [])
            if not isinstance(prompts, list):
                return None
            return OverlapJudgment(
                verdict=OverlapVerdict(str(raw["verdict"])),
                reason=str(raw["reason"]),
                borderline_prompts=tuple(str(p) for p in prompts),
                suggestion=None if raw.get("suggestion") is None else str(raw["suggestion"]),
            )
        except (KeyError, TypeError, ValueError):
            return None

    def put_pair_judgment(self, key: str, judgment: OverlapJudgment) -> None:
        self._write_json(
            "overlap-pairs",
            key,
            {
                "schema": CACHE_SCHEMA_VERSION,
                "verdict": judgment.verdict.value,
                "reason": judgment.reason,
                "borderline_prompts": list(judgment.borderline_prompts),
                "suggestion": judgment.suggestion,
            },
        )

    def get_routing_probe(self, key: str) -> RoutingProbeResult | None:
        raw = self._read_json("routing-probes", key)
        if not isinstance(raw, dict) or raw.get("schema") != CACHE_SCHEMA_VERSION:
            return None
        try:
            selected = raw.get("selected_skills", [])
            if not isinstance(selected, list):
                return None
            return RoutingProbeResult(
                prompt=str(raw["prompt"]),
                selected_skills=tuple(str(s) for s in selected),
                ambiguous=bool(raw.get("ambiguous", False)),
                rationale=None if raw.get("rationale") is None else str(raw["rationale"]),
            )
        except (KeyError, TypeError, ValueError):
            return None

    def put_routing_probe(self, key: str, probe: RoutingProbeResult) -> None:
        self._write_json(
            "routing-probes",
            key,
            {
                "schema": CACHE_SCHEMA_VERSION,
                "prompt": probe.prompt,
                "selected_skills": list(probe.selected_skills),
                "ambiguous": probe.ambiguous,
                "rationale": probe.rationale,
            },
        )
