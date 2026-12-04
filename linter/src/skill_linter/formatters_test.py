"""Tests for grouped, readable text formatting of lint reports."""

import json

from skill_linter.formatters import format_report_json, format_report_text
from skill_linter.models.catalog_report import CatalogReport
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.overlap import OverlapSummary
from skill_linter.models.severity import Severity


def test_format_report_text_groups_by_skill_with_clear_separation_and_pass_sections() -> None:
    report = CatalogReport(
        skill_count=2,
        skills=("alpha-skill", "beta-skill"),
        diagnostics=(
            Diagnostic(
                rule="unused-resources",
                severity=Severity.WARN,
                message="unused resource 'scripts/old.py' is never referenced from SKILL.md",
                skill="alpha-skill",
                file="alpha-skill/SKILL.md",
            ),
            Diagnostic(
                rule="skill-name",
                severity=Severity.ERROR,
                message="frontmatter name must match folder name",
                skill="alpha-skill",
                file="alpha-skill/SKILL.md",
                line=2,
            ),
        ),
    )

    output = format_report_text(report)

    assert "SKILL: alpha-skill  [1 error, 1 warning]" in output
    assert "SKILL: beta-skill  [PASS]" in output
    assert "  No issues found." in output
    # Errors sort ahead of warnings inside a skill section
    assert output.index("[ERROR] skill-name") < output.index("[WARN] unused-resources")
    # Distinct blank-line separation between skill blocks
    assert "\n\n\n" in output
    assert "Summary: checked 2 skill(s) — 1 error(s), 1 warning(s)." in output


def test_format_report_includes_overlap_summary_in_text_and_json() -> None:
    report = CatalogReport(
        skill_count=7,
        skills=("alpha-skill",),
        diagnostics=(),
        overlap_summary=OverlapSummary(
            skills_evaluated=7,
            embedding_model="openai/text-embedding-3-small",
            candidate_pairs=2,
            routing_probes=1,
            flagged_pairs=0,
        ),
    )

    text = format_report_text(report)
    assert (
        "Overlap check: 7 skill(s) via openai/text-embedding-3-small — "
        "2 candidate pair(s) judged, 1 routing probe(s), 0 flagged."
    ) in text

    payload = json.loads(format_report_json(report))
    assert payload["overlap"] == {
        "skills_evaluated": 7,
        "embedding_model": "openai/text-embedding-3-small",
        "candidate_pairs": 2,
        "routing_probes": 1,
        "flagged_pairs": 0,
    }
