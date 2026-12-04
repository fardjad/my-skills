"""Tests for the 3-stage skill activation-overlap detector (recall, pairwise judge, routing probe, cache)."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Sequence

from skill_linter.config import CheckConfig
from skill_linter.models.llm_config import LlmConfig
from skill_linter.models.overlap import OverlapJudgment, OverlapVerdict, RoutingProbeResult
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument
from skill_linter.rules.overlap_rules import (
    OVERLAP_RULE_ID,
    evaluate_activation_overlap,
)


def _skill(folder: str, description: str) -> SkillDocument:
    raw = f"---\nname: {folder}\ndescription: {description}\n---\n\n# {folder}\n"
    return SkillDocument(
        folder=folder,
        root=Path(f"/tmp/{folder}"),
        skill_file=Path(f"/tmp/{folder}/SKILL.md"),
        raw=raw,
        has_frontmatter=True,
        frontmatter_raw=f"name: {folder}\ndescription: {description}",
        frontmatter={"name": folder, "description": description},
        yaml_error=None,
        body=f"# {folder}\n",
        files=frozenset({"SKILL.md"}),
    )


class _FakeEmbedder:
    def __init__(self, vectors_by_prefix: dict[str, tuple[float, ...]]) -> None:
        self._vectors = vectors_by_prefix
        self.calls: list[list[str]] = []

    async def embed(self, texts: Sequence[str]) -> list[tuple[float, ...]]:
        batch = list(texts)
        self.calls.append(batch)
        result: list[tuple[float, ...]] = []
        for text in batch:
            name = text.split(":", 1)[0].strip()
            result.append(self._vectors[name])
        return result


class _FakeOverlapJudge:
    def __init__(
        self,
        judgments: dict[frozenset[str], OverlapJudgment],
        probes: dict[str, RoutingProbeResult] | None = None,
    ) -> None:
        self._judgments = judgments
        self._probes = probes or {}
        self.pair_calls: list[str] = []
        self.probe_calls: list[str] = []

    async def judge_overlap(self, system_prompt: str, user_prompt: str) -> OverlapJudgment:
        self.pair_calls.append(user_prompt)
        names = {
            line.split(": ", 1)[1].strip()
            for line in user_prompt.splitlines()
            if line.startswith("- name: ")
        }
        return self._judgments.get(
            frozenset(names),
            OverlapJudgment(verdict=OverlapVerdict.DISJOINT, reason="distinct triggers"),
        )

    async def probe_routing(self, system_prompt: str, user_prompt: str) -> RoutingProbeResult:
        self.probe_calls.append(user_prompt)
        req_line = next(
            (line.split("User request: ", 1)[1] for line in user_prompt.splitlines() if line.startswith("User request: ")),
            "",
        )
        return self._probes.get(
            req_line,
            RoutingProbeResult(prompt=req_line, selected_skills=(), ambiguous=False),
        )


def test_stage1_filters_to_top_k_similar_pairs_and_skips_unrelated_skills() -> None:
    skills = [
        _skill("prose-polish", "Humanize and clean up prose in docs and blog posts."),
        _skill("doc-voice", "Rewrite technical prose and READMEs to remove robotic tone."),
        _skill("sql-tuning", "Optimize PostgreSQL query plans and composite indexes."),
    ]
    embedder = _FakeEmbedder(
        {
            "prose-polish": (1.0, 0.0),
            "doc-voice": (0.98, 0.2),
            "sql-tuning": (0.0, 1.0),
        }
    )
    judge = _FakeOverlapJudge(
        judgments={
            frozenset({"prose-polish", "doc-voice"}): OverlapJudgment(
                verdict=OverlapVerdict.REDUNDANT,
                reason="Both trigger on polishing prose in docs.",
                borderline_prompts=("Humanize this README",),
                suggestion="Merge or exclude READMEs from one skill.",
            )
        }
    )
    config = CheckConfig(llm=LlmConfig(overlap_routing_probe=False))

    diags = asyncio.run(evaluate_activation_overlap(skills, config, judge, embedder=embedder))

    assert len(judge.pair_calls) == 1
    assert len(diags) == 1
    assert diags[0].rule == OVERLAP_RULE_ID
    assert diags[0].severity is Severity.WARN
    assert diags[0].skill == "doc-voice"
    assert "redundant" in diags[0].message
    assert "Humanize this README" in diags[0].message


def test_stage3_routing_probe_suppresses_boundary_ambiguous_false_positive() -> None:
    skills = [
        _skill("docs-structure", "Organize documentation into tutorials, how-to guides, and references."),
        _skill("prose-polish", "Humanize prose and remove AI tone from blog posts and READMEs."),
    ]
    embedder = _FakeEmbedder({"docs-structure": (0.9, 0.4), "prose-polish": (0.85, 0.5)})
    judge = _FakeOverlapJudge(
        judgments={
            frozenset({"docs-structure", "prose-polish"}): OverlapJudgment(
                verdict=OverlapVerdict.BOUNDARY_AMBIGUOUS,
                reason="Both mention docs.",
                borderline_prompts=("Clean up the tone of this tutorial",),
            )
        },
        probes={
            "Clean up the tone of this tutorial": RoutingProbeResult(
                prompt="Clean up the tone of this tutorial",
                selected_skills=("prose-polish",),
                ambiguous=False,
            )
        },
    )

    diags = asyncio.run(evaluate_activation_overlap(skills, CheckConfig(), judge, embedder=embedder))

    assert diags == []
    assert len(judge.probe_calls) == 1


def test_stage3_routing_probe_keeps_finding_when_router_coactivates_or_marks_ambiguous() -> None:
    skills = [
        _skill("docs-structure", "Write and edit documentation files."),
        _skill("prose-polish", "Edit documentation prose to sound natural."),
    ]
    embedder = _FakeEmbedder({"docs-structure": (0.95, 0.3), "prose-polish": (0.94, 0.34)})
    judge = _FakeOverlapJudge(
        judgments={
            frozenset({"docs-structure", "prose-polish"}): OverlapJudgment(
                verdict=OverlapVerdict.BOUNDARY_AMBIGUOUS,
                reason="Both match editing documentation.",
                borderline_prompts=("Improve our onboarding documentation",),
            )
        },
        probes={
            "Improve our onboarding documentation": RoutingProbeResult(
                prompt="Improve our onboarding documentation",
                selected_skills=("docs-structure", "prose-polish"),
                ambiguous=True,
            )
        },
    )

    diags = asyncio.run(evaluate_activation_overlap(skills, CheckConfig(), judge, embedder=embedder))

    assert len(diags) == 1
    assert "routing probe confirmed 1/1 prompt(s)" in diags[0].message


def test_overlap_cache_reuses_embeddings_and_pair_judgments_and_invalidates_only_edited_skill(
    tmp_path: Path,
) -> None:
    s_a = _skill("alpha", "Manage deployment pipelines and release rollbacks.")
    s_b = _skill("beta", "Manage release pipelines and production rollbacks.")
    s_c = _skill("gamma", "Inspect SQL query execution plans.")
    embedder = _FakeEmbedder(
        {
            "alpha": (1.0, 0.0),
            "beta": (0.99, 0.1),
            "gamma": (0.0, 1.0),
        }
    )
    judge = _FakeOverlapJudge(
        judgments={
            frozenset({"alpha", "beta"}): OverlapJudgment(
                verdict=OverlapVerdict.DISJOINT,
                reason="Separated by scope.",
            )
        }
    )
    config = CheckConfig()

    asyncio.run(evaluate_activation_overlap([s_a, s_b, s_c], config, judge, embedder=embedder, cache_dir=tmp_path))
    assert len(embedder.calls) == 1
    assert len(embedder.calls[0]) == 3
    assert len(judge.pair_calls) == 1

    # Second run with identical catalog hits cache for all embeddings and pairs.
    asyncio.run(evaluate_activation_overlap([s_a, s_b, s_c], config, judge, embedder=embedder, cache_dir=tmp_path))
    assert len(embedder.calls) == 1
    assert len(judge.pair_calls) == 1

    # Editing only alpha re-embeds only alpha and re-judges only its affected pair.
    s_a_edited = _skill("alpha", "Manage canary deployment pipelines and release rollbacks.")
    asyncio.run(
        evaluate_activation_overlap([s_a_edited, s_b, s_c], config, judge, embedder=embedder, cache_dir=tmp_path)
    )
    assert len(embedder.calls) == 2
    assert len(embedder.calls[1]) == 1
    assert embedder.calls[1][0].startswith("alpha:")
    assert len(judge.pair_calls) == 2


def test_overlap_rule_respects_config_off() -> None:
    skills = [
        _skill("alpha", "Edit markdown docs."),
        _skill("beta", "Edit markdown docs."),
    ]
    embedder = _FakeEmbedder({"alpha": (1.0, 0.0), "beta": (1.0, 0.0)})
    judge = _FakeOverlapJudge({})
    config = CheckConfig(rules={OVERLAP_RULE_ID: Severity.OFF})

    diags = asyncio.run(evaluate_activation_overlap(skills, config, judge, embedder=embedder))

    assert diags == []
    assert embedder.calls == []
    assert judge.pair_calls == []
