"""Rule package: deterministic static rules + opt-in LLM semantic rules."""

from skill_linter.rules.llm_rules import LLM_RULE_META as _PER_SKILL_LLM_RULE_META
from skill_linter.rules.llm_rules import evaluate_skills_llm
from skill_linter.rules.overlap_rules import (
    OVERLAP_RULE_ID,
    OVERLAP_RULE_META,
    evaluate_activation_overlap,
    evaluate_activation_overlap_with_summary,
)
from skill_linter.rules.static_rules import (
    STATIC_RULE_META,
    check_static_catalog,
    check_static_skill,
    find_unused_resources,
)
from skill_linter.suppressions import SUPPRESSION_RULE_META

LLM_RULE_META = {
    **_PER_SKILL_LLM_RULE_META,
    **OVERLAP_RULE_META,
}
STATIC_RULES = {
    **STATIC_RULE_META,
    **SUPPRESSION_RULE_META,
}
ALL_RULES = {
    **STATIC_RULES,
    **LLM_RULE_META,
}

__all__ = [
    "ALL_RULES",
    "LLM_RULE_META",
    "OVERLAP_RULE_ID",
    "OVERLAP_RULE_META",
    "STATIC_RULES",
    "check_static_catalog",
    "check_static_skill",
    "evaluate_activation_overlap_with_summary",
    "evaluate_activation_overlap",
    "evaluate_skills_llm",
    "find_unused_resources",
]
