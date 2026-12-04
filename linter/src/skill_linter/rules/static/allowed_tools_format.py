"""Rule: allowed-tools-format — allowed-tools is a space-separated string."""

from __future__ import annotations

from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument

RULE = RuleMeta(
    "allowed-tools-format",
    Severity.WARN,
    "Spec: allowed-tools is a space-separated string.",
)


def check(skill: SkillDocument, _config: CheckConfig, skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.is_valid_yaml:
        return
    fm = skill.frontmatter or {}
    if "allowed-tools" in fm and not isinstance(fm["allowed-tools"], str):
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message="allowed-tools must be a space-separated string",
            skill=skill.folder,
            file=skill_rel,
        )
