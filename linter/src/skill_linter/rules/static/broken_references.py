"""Rule: broken-references — relative links and resource paths resolve inside the skill folder."""

from __future__ import annotations

from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument
from skill_linter.rules.static_helpers import inspect_references

RULE = RuleMeta(
    "broken-references",
    Severity.ERROR,
    "Relative links and references/, scripts/, assets/ paths in SKILL.md exist inside the skill folder.",
)


def check(skill: SkillDocument, _config: CheckConfig, skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.is_valid_yaml:
        return
    broken, _ = inspect_references(skill.body, skill.files)
    for problem in broken:
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message=problem,
            skill=skill.folder,
            file=skill_rel,
        )
