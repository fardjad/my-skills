"""Rule: duplicate-name — frontmatter names are unique across the catalog."""

from __future__ import annotations

from typing import Iterator, Sequence

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument

RULE = RuleMeta(
    "duplicate-name",
    Severity.ERROR,
    "Spec: frontmatter names are unique across the catalog.",
)


def check(skills: Sequence[SkillDocument], _config: CheckConfig) -> Iterator[Diagnostic]:
    owner_by_name: dict[str, str] = {}

    for skill in skills:
        if not skill.is_valid_yaml:
            continue
        name = skill.get_str("name")
        if not name:
            continue
        if name in owner_by_name:
            yield Diagnostic(
                rule=RULE.id,
                severity=RULE.default_severity,
                message=f"duplicated frontmatter name ({name}), already used by {owner_by_name[name]}",
                skill=skill.folder,
                file=f"{skill.folder}/SKILL.md",
            )
        else:
            owner_by_name[name] = skill.folder
