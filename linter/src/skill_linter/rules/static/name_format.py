"""Rule: name-format — frontmatter `name` is strict kebab-case and <= 64 chars."""

from __future__ import annotations

from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument
from skill_linter.rules.static_helpers import KEBAB_RE

MAX_NAME = 64

RULE = RuleMeta(
    "name-format",
    Severity.ERROR,
    "Spec: name is 1-64 chars of a-z, 0-9 and single hyphens, not starting/ending with a hyphen.",
)


def check(skill: SkillDocument, _config: CheckConfig, skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.is_valid_yaml:
        return
    name = skill.get_str("name")
    if name and (not KEBAB_RE.match(name) or len(name) > MAX_NAME):
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message=f"frontmatter name must be strict kebab-case (a-z, 0-9, single hyphens) and <= {MAX_NAME} chars",
            skill=skill.folder,
            file=skill_rel,
        )
