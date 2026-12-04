"""Rule: compatibility-length — compatibility is 1-500 characters."""

from __future__ import annotations

from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument

MAX_COMPATIBILITY = 500

RULE = RuleMeta(
    "compatibility-length",
    Severity.ERROR,
    "Spec: compatibility is 1-500 characters.",
)


def check(skill: SkillDocument, _config: CheckConfig, skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.is_valid_yaml or not skill.has_key("compatibility"):
        return
    compat = skill.get_str("compatibility")
    if not compat or len(compat) > MAX_COMPATIBILITY:
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message=f"compatibility must be 1-{MAX_COMPATIBILITY} characters (has {len(compat)})",
            skill=skill.folder,
            file=skill_rel,
        )
