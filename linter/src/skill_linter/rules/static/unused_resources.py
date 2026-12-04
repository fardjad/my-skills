"""Rule: unused-resources — files in references/, scripts/, assets/ are referenced from SKILL.md."""

from __future__ import annotations

from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument
from skill_linter.rules.static_helpers import find_unused_resources

RULE = RuleMeta(
    "unused-resources",
    Severity.WARN,
    "Files in references/, scripts/, and assets/ are referenced from SKILL.md.",
)


def check(skill: SkillDocument, _config: CheckConfig, skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.is_valid_yaml:
        return
    for unused in find_unused_resources(skill.body, skill.files):
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message=f"unused resource '{unused}' is never referenced from SKILL.md",
            skill=skill.folder,
            file=skill_rel,
        )
