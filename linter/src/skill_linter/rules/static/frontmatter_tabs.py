"""Rule: frontmatter-tabs — YAML frontmatter must not contain tab characters."""

from __future__ import annotations

from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument

RULE = RuleMeta(
    "frontmatter-tabs",
    Severity.ERROR,
    "Spec: YAML frontmatter must not contain tab characters.",
)


def check(skill: SkillDocument, _config: CheckConfig, skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.has_frontmatter:
        return
    tab_lines = [
        idx + 2
        for idx, line in enumerate((skill.frontmatter_raw or "").split("\n"))
        if "\t" in line
    ]
    if tab_lines:
        joined = ", ".join(str(n) for n in tab_lines)
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message=f"YAML frontmatter must not contain tabs (lines {joined})",
            skill=skill.folder,
            file=skill_rel,
            line=tab_lines[0],
        )
