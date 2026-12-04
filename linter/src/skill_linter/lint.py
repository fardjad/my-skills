"""Orchestrator composing deterministic static rules and optional LLM semantic rules."""

from __future__ import annotations

import asyncio
from dataclasses import replace
from pathlib import Path
from typing import Iterable

from skill_linter.config import CheckConfig
from skill_linter.llm.port import EmbeddingProvider, OverlapJudge, SkillJudge
from skill_linter.models.catalog_report import CatalogReport
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.overlap import OverlapSummary
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument
from skill_linter.parser import discover_skill_dirs, load_skill_dir
from skill_linter.rules import (
    ALL_RULES,
    check_static_catalog,
    check_static_skill,
    evaluate_activation_overlap_with_summary,
    evaluate_skills_llm,
)
from skill_linter.suppressions import SkillSuppressions, parse_suppressions
_SEVERITY_RANK = {
    Severity.OFF: 0,
    Severity.WARN: 1,
    Severity.ERROR: 2,
}


def _apply_config(
    diagnostics: Iterable[Diagnostic],
    config: CheckConfig,
    suppressions: dict[str, SkillSuppressions] | None = None,
) -> list[Diagnostic]:
    result: list[Diagnostic] = []
    for diag in diagnostics:
        if suppressions:
            skill_sup = suppressions.get(diag.skill)
            if skill_sup is not None and skill_sup.is_suppressed(diag):
                continue
        effective = config.effective_severity(diag.rule, diag.severity, skill=diag.skill)
        meta = ALL_RULES.get(diag.rule)
        if meta is not None and meta.max_severity is not None:
            if _SEVERITY_RANK[effective] > _SEVERITY_RANK[meta.max_severity]:
                effective = meta.max_severity
        if effective is Severity.OFF:
            continue
        result.append(replace(diag, severity=effective) if effective is not diag.severity else diag)
    return result


def lint_skill(skill: SkillDocument, config: CheckConfig | None = None) -> list[Diagnostic]:
    """Run all single-skill deterministic checks on a parsed SkillDocument."""
    cfg = config or CheckConfig()
    skill_rel = f"{skill.folder}/SKILL.md"
    skill_sup, sup_diags = parse_suppressions(skill, ALL_RULES, skill_rel)
    raw_diags: list[Diagnostic] = list(sup_diags)
    raw_diags.extend(check_static_skill(skill, cfg, skill_rel))
    return _apply_config(raw_diags, cfg, {skill.folder: skill_sup})


def lint_catalog(
    target: Path,
    config: CheckConfig | None = None,
    *,
    judge: SkillJudge | None = None,
    overlap_judge: OverlapJudge | None = None,
    embedder: EmbeddingProvider | None = None,
    cache_dir: Path | None = None,
) -> CatalogReport:
    cfg = config or CheckConfig()
    skill_dirs = discover_skill_dirs(target)
    raw_diags: list[Diagnostic] = []
    loaded: list[SkillDocument] = []
    suppressions: dict[str, SkillSuppressions] = {}

    for skill_dir in skill_dirs:
        doc = load_skill_dir(skill_dir)
        if doc is None:
            raw_diags.append(
                Diagnostic(
                    rule="skill-file",
                    severity=Severity.ERROR,
                    message="missing SKILL.md",
                    skill=skill_dir.name,
                    file=f"{skill_dir.name}/SKILL.md",
                    line=1,
                )
            )
            continue
        loaded.append(doc)
        skill_rel = f"{doc.folder}/SKILL.md"
        skill_sup, sup_diags = parse_suppressions(doc, ALL_RULES, skill_rel)
        suppressions[doc.folder] = skill_sup
        raw_diags.extend(sup_diags)
        raw_diags.extend(check_static_skill(doc, cfg, skill_rel))

    raw_diags.extend(check_static_catalog(loaded, cfg))

    effective_overlap_judge: OverlapJudge | None = overlap_judge
    if effective_overlap_judge is None and judge is not None and hasattr(judge, "judge_overlap"):
        effective_overlap_judge = judge  # type: ignore[assignment]

    overlap_summary: OverlapSummary | None = None
    if (judge is not None or effective_overlap_judge is not None) and loaded:
        async def _run_llm() -> tuple[list[Diagnostic], OverlapSummary | None]:
            diags: list[Diagnostic] = []
            summary: OverlapSummary | None = None
            if judge is not None:
                diags.extend(await evaluate_skills_llm(loaded, cfg, judge, cache_dir=cache_dir))
            if effective_overlap_judge is not None and len(loaded) >= 2:
                overlap_diags, summary = await evaluate_activation_overlap_with_summary(
                    loaded,
                    cfg,
                    effective_overlap_judge,
                    embedder=embedder,
                    cache_dir=cache_dir,
                )
                diags.extend(overlap_diags)
            return diags, summary

        llm_diags, overlap_summary = asyncio.run(_run_llm())
        raw_diags.extend(llm_diags)

    return CatalogReport(
        diagnostics=tuple(_apply_config(raw_diags, cfg, suppressions)),
        skill_count=len(skill_dirs),
        skills=tuple(d.name for d in skill_dirs),
        overlap_summary=overlap_summary,
    )
