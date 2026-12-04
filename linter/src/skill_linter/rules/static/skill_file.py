"""Rule: skill-file — each skill folder contains SKILL.md."""

from __future__ import annotations

from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity

RULE = RuleMeta("skill-file", Severity.ERROR, "Each skill folder contains SKILL.md.")
