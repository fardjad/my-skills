"""Rule: description-budget — Stage-1 always-loaded metadata stays within token budget.

Three-stage progressive-loading budget (~100 tokens always loaded) from the Agent Skills
specification (https://agentskills.io/) and Uber Engineering, "How Uber Evals 1 Million
Agent Skill Invocations a Month" (https://www.uber.com/nl/en/blog/optimizing-ubers-agent-skills/).
"""

from __future__ import annotations

from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument
from skill_linter.text import estimate_tokens

RULE = RuleMeta(
    "description-budget",
    Severity.WARN,
    "Stage-1 always-loaded metadata (name + description) stays within token budget (default 100).",
)


def check(skill: SkillDocument, config: CheckConfig, skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.is_valid_yaml:
        return
    description = skill.get_str("description")
    if not description:
        return
    name = skill.get_str("name")
    stage1_tokens = estimate_tokens(f"{name or skill.folder}\n{description}")
    if stage1_tokens > config.max_description_tokens:
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message=(
                f"Stage-1 always-loaded metadata is ~{stage1_tokens} tokens "
                f"(recommended max {config.max_description_tokens})"
            ),
            skill=skill.folder,
            file=skill_rel,
        )
