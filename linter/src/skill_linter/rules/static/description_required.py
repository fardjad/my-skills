"""Rule: description-required — frontmatter `description` is present."""

from __future__ import annotations

from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument

RULE = RuleMeta("description-required", Severity.ERROR, "Spec: frontmatter `description` is present.")


def check(skill: SkillDocument, _config: CheckConfig, skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.is_valid_yaml:
        return
    if not skill.get_str("description"):
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message="frontmatter description is required",
            skill=skill.folder,
            file=skill_rel,
        )
