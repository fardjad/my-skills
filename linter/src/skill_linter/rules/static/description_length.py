"""Rule: description-length — frontmatter `description` is at most 1024 characters."""

from __future__ import annotations

from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument

MAX_DESCRIPTION = 1024

RULE = RuleMeta(
    "description-length",
    Severity.ERROR,
    "Spec: description is at most 1024 characters.",
)


def check(skill: SkillDocument, _config: CheckConfig, skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.is_valid_yaml:
        return
    description = skill.get_str("description")
    if description and len(description) > MAX_DESCRIPTION:
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message=f"description has {len(description)} characters (max {MAX_DESCRIPTION})",
            skill=skill.folder,
            file=skill_rel,
        )
