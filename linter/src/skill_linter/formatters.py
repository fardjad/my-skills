"""Pure output formatters for lint reports and context-budget stats."""

from __future__ import annotations

from collections import defaultdict
import json
import textwrap

from skill_linter.models.catalog_report import CatalogReport
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.severity import Severity
from skill_linter.models.stats import CatalogStats

_SEVERITY_ORDER = {
    Severity.ERROR: 0,
    Severity.WARN: 1,
    Severity.OFF: 2,
}
_RULE_DIVIDER = "─" * 72
_CATALOG_KEY = "<catalog>"


def _format_diagnostic_block(diag: Diagnostic) -> list[str]:
    badge = diag.severity.value.upper()
    loc = diag.file or ""
    if loc and diag.line is not None:
        loc = f"{loc}:{diag.line}"
    header = f"  [{badge}] {diag.rule}"
    if loc:
        header = f"{header}  ({loc})"
    wrapped = textwrap.wrap(diag.message, width=88) or [""]
    return [header, *(f"    {line}" for line in wrapped)]


def _skill_status(diags: list[Diagnostic]) -> str:
    errors = sum(1 for d in diags if d.severity is Severity.ERROR)
    warnings = sum(1 for d in diags if d.severity is Severity.WARN)
    if not diags:
        return "PASS"
    parts: list[str] = []
    if errors:
        parts.append(f"{errors} error{'s' if errors != 1 else ''}")
    if warnings:
        parts.append(f"{warnings} warning{'s' if warnings != 1 else ''}")
    return ", ".join(parts)


def format_report_text(report: CatalogReport) -> str:
    grouped: dict[str, list[Diagnostic]] = defaultdict(list)
    for diag in report.diagnostics:
        key = diag.skill or _CATALOG_KEY
        grouped[key].append(diag)

    ordered_skills: list[str] = list(report.skills)
    for key in grouped:
        if key != _CATALOG_KEY and key not in ordered_skills:
            ordered_skills.append(key)

    sections: list[str] = []
    for skill in ordered_skills:
        diags = sorted(
            grouped.get(skill, []),
            key=lambda d: (_SEVERITY_ORDER[d.severity], d.rule, d.file or "", d.line or 0),
        )
        status = _skill_status(diags)
        block = [
            _RULE_DIVIDER,
            f"SKILL: {skill}  [{status}]",
            _RULE_DIVIDER,
        ]
        if not diags:
            block.append("  No issues found.")
        else:
            for idx, diag in enumerate(diags):
                if idx > 0:
                    block.append("")
                block.extend(_format_diagnostic_block(diag))
        sections.append("\n".join(block))

    if _CATALOG_KEY in grouped:
        catalog_diags = sorted(
            grouped[_CATALOG_KEY],
            key=lambda d: (_SEVERITY_ORDER[d.severity], d.rule, d.file or "", d.line or 0),
        )
        block = [
            _RULE_DIVIDER,
            f"CATALOG  [{_skill_status(catalog_diags)}]",
            _RULE_DIVIDER,
        ]
        for idx, diag in enumerate(catalog_diags):
            if idx > 0:
                block.append("")
            block.extend(_format_diagnostic_block(diag))
        sections.append("\n".join(block))

    summary_lines = [
        f"Summary: checked {report.skill_count} skill(s) — "
        f"{report.errors} error(s), {report.warnings} warning(s)."
    ]
    if report.overlap_summary is not None:
        ov = report.overlap_summary
        via = f"via {ov.embedding_model}" if ov.embedding_model else "(lexical only)"
        probe_part = f", {ov.routing_probes} routing probe(s)" if ov.routing_probes else ""
        summary_lines.append(
            f"Overlap check: {ov.skills_evaluated} skill(s) {via} — "
            f"{ov.candidate_pairs} candidate pair(s) judged{probe_part}, {ov.flagged_pairs} flagged."
        )
    summary = "\n".join(summary_lines)
    if sections:
        return "\n\n\n".join(sections) + "\n\n" + "=" * 72 + "\n" + summary
    return summary
def format_report_json(report: CatalogReport) -> str:
    payload: dict[str, object] = {
        "skill_count": report.skill_count,
        "errors": report.errors,
        "warnings": report.warnings,
        "diagnostics": [
            {
                "rule": d.rule,
                "severity": d.severity.value,
                "skill": d.skill,
                "file": d.file,
                "line": d.line,
                "message": d.message,
            }
            for d in report.diagnostics
        ],
    }
    if report.overlap_summary is not None:
        ov = report.overlap_summary
        payload["overlap"] = {
            "skills_evaluated": ov.skills_evaluated,
            "embedding_model": ov.embedding_model,
            "candidate_pairs": ov.candidate_pairs,
            "routing_probes": ov.routing_probes,
            "flagged_pairs": ov.flagged_pairs,
        }
    return json.dumps(payload, indent=2)


def _gh_escape_prop(value: str) -> str:
    return (
        value.replace("%", "%25")
        .replace("\r", "%0D")
        .replace("\n", "%0A")
        .replace(":", "%3A")
        .replace(",", "%2C")
    )


def _gh_escape_data(value: str) -> str:
    return value.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")


def format_report_github(report: CatalogReport) -> str:
    lines: list[str] = []
    for diag in report.diagnostics:
        cmd = "error" if diag.severity is Severity.ERROR else "warning"
        props = [f"title={_gh_escape_prop(diag.rule)}"]
        if diag.file:
            props.append(f"file={_gh_escape_prop(diag.file)}")
        if diag.line is not None:
            props.append(f"line={diag.line}")
        lines.append(f"::{cmd} {','.join(props)}::{_gh_escape_data(diag.message)}")
    return "\n".join(lines)


def format_stats_text(stats: CatalogStats) -> str:
    if not stats.skills:
        return "No skills found."
    header = f"{'SKILL':32} {'STAGE1 (~tok)':>13} {'STAGE2 (~tok)':>13} {'LINES':>7} {'STAGE3 (~tok)':>13} {'FILES':>6}"
    sep = "-" * len(header)
    rows = [header, sep]
    for s in stats.skills:
        rows.append(
            f"{s.folder[:32]:32} "
            f"{s.stage1_metadata.tokens:>13} "
            f"{s.stage2_body.tokens:>13} "
            f"{s.stage2_body.lines:>7} "
            f"{s.stage3_resources.tokens:>13} "
            f"{s.stage3_resources.file_count:>6}"
        )
    rows.append(sep)
    rows.append(
        f"{f'TOTAL ({len(stats.skills)} skills)':32} "
        f"{stats.total_stage1_tokens:>13} "
        f"{stats.total_stage2_tokens:>13} "
        f"{'':>7} "
        f"{stats.total_stage3_tokens:>13} "
        f"{'':>6}"
    )
    return "\n".join(rows)


def format_stats_json(stats: CatalogStats) -> str:
    payload = {
        "skill_count": len(stats.skills),
        "totals": {
            "stage1_tokens": stats.total_stage1_tokens,
            "stage2_tokens": stats.total_stage2_tokens,
            "stage3_tokens": stats.total_stage3_tokens,
        },
        "skills": [
            {
                "folder": s.folder,
                "name": s.name,
                "stage1_metadata": {"chars": s.stage1_metadata.chars, "tokens": s.stage1_metadata.tokens},
                "stage2_body": {
                    "chars": s.stage2_body.chars,
                    "tokens": s.stage2_body.tokens,
                    "lines": s.stage2_body.lines,
                },
                "stage3_resources": {
                    "chars": s.stage3_resources.chars,
                    "tokens": s.stage3_resources.tokens,
                    "file_count": s.stage3_resources.file_count,
                    "unused_files": list(s.stage3_resources.unused_files),
                },
            }
            for s in stats.skills
        ],
    }
    return json.dumps(payload, indent=2)
