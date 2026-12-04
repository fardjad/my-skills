"""Rule: tools-field — `tools` is not a spec field; use `allowed-tools`."""

from __future__ import annotations

from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument

RULE = RuleMeta(
    "tools-field",
    Severity.WARN,
    "Spec: `tools` is not a spec field; use `allowed-tools`.",
)


def check(skill: SkillDocument, _config: CheckConfig, skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.is_valid_yaml:
        return
    if "tools" in (skill.frontmatter or {}):
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message="`tools` is not part of the Agent Skills spec; use `allowed-tools` (space-separated string)",
            skill=skill.folder,
            file=skill_rel,
        )
