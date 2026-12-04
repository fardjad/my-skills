"""Rule: max-lines — Stage-2 SKILL.md body line budget.

Three-stage progressive-loading budget (<500 lines) from the Agent Skills specification
(https://agentskills.io/) and Uber Engineering, "How Uber Evals 1 Million Agent Skill
Invocations a Month" (https://www.uber.com/nl/en/blog/optimizing-ubers-agent-skills/).
"""

from __future__ import annotations

from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument

RULE = RuleMeta(
    "max-lines",
    Severity.WARN,
    "Stage-2 budget: SKILL.md body stays under the configured line count (default 500).",
)


def check(skill: SkillDocument, config: CheckConfig, skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.is_valid_yaml:
        return
    body_lines = len(skill.body.splitlines())
    if body_lines > config.max_body_lines:
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message=(
                f"SKILL.md body has {body_lines} lines (recommended max {config.max_body_lines}); "
                "move detail to references/"
            ),
            skill=skill.folder,
            file=skill_rel,
        )
