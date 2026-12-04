"""Rule: folder-name — folder name is strict kebab-case."""

from __future__ import annotations

from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument
from skill_linter.rules.static_helpers import KEBAB_RE

RULE = RuleMeta("folder-name", Severity.ERROR, "Spec: folder name is strict kebab-case.")


def check(skill: SkillDocument, _config: CheckConfig, skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.is_valid_yaml:
        return
    if not KEBAB_RE.match(skill.folder):
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message="folder name must be strict kebab-case",
            skill=skill.folder,
            file=skill_rel,
        )
