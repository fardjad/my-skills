"""Rule: name-matches-folder — frontmatter `name` matches the skill folder name."""

from __future__ import annotations

from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument

RULE = RuleMeta(
    "name-matches-folder",
    Severity.ERROR,
    "Spec: frontmatter `name` matches the skill folder name.",
)


def check(skill: SkillDocument, _config: CheckConfig, skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.is_valid_yaml:
        return
    name = skill.get_str("name")
    if name and name != skill.folder:
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message=f"name ({name}) must match the folder name ({skill.folder})",
            skill=skill.folder,
            file=skill_rel,
        )
