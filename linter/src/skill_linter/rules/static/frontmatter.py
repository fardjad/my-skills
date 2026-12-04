"""Rule: frontmatter — SKILL.md starts with valid YAML frontmatter between --- delimiters."""

from __future__ import annotations

from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument

RULE = RuleMeta(
    "frontmatter",
    Severity.ERROR,
    "Spec: SKILL.md starts with valid YAML frontmatter between --- delimiters.",
)


def check(skill: SkillDocument, _config: CheckConfig, skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.has_frontmatter:
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message="SKILL.md must start with YAML frontmatter between --- delimiters",
            skill=skill.folder,
            file=skill_rel,
            line=1,
        )
        return
    if not skill.is_valid_yaml:
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message=f"invalid YAML frontmatter ({skill.yaml_error or 'expected a mapping'})",
            skill=skill.folder,
            file=skill_rel,
            line=1,
        )
