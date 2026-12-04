"""Deterministic static rules (one module per rule)."""

from __future__ import annotations

from typing import Iterator, Sequence

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.skill import SkillDocument
from skill_linter.rules.static import (
    allowed_tools_format,
    broken_references,
    compatibility_length,
    description_budget,
    description_length,
    description_required,
    duplicate_name,
    folder_name,
    frontmatter,
    frontmatter_tabs,
    max_lines,
    metadata_format,
    name_format,
    name_matches_folder,
    name_required,
    no_local_paths,
    no_mcp_json,
    skill_file,
    tools_field,
    unused_resources,
)
from skill_linter.rules.static_helpers import (
    CatalogRuleCheck,
    SingleSkillRuleCheck,
    find_unused_resources,
)

_SINGLE_SKILL_RULE_MODULES = (
    frontmatter,
    frontmatter_tabs,
    folder_name,
    name_required,
    name_format,
    name_matches_folder,
    description_required,
    description_length,
    description_budget,
    compatibility_length,
    metadata_format,
    allowed_tools_format,
    tools_field,
    max_lines,
    broken_references,
    unused_resources,
    no_mcp_json,
    no_local_paths,
)

_CATALOG_RULE_MODULES = (duplicate_name,)

_ALL_STATIC_RULE_MODULES = (
    skill_file,
    *_SINGLE_SKILL_RULE_MODULES,
    *_CATALOG_RULE_MODULES,
)

STATIC_RULE_META: dict[str, RuleMeta] = {
    mod.RULE.id: mod.RULE for mod in _ALL_STATIC_RULE_MODULES
}

SINGLE_SKILL_CHECKS: tuple[SingleSkillRuleCheck, ...] = tuple(
    mod.check for mod in _SINGLE_SKILL_RULE_MODULES
)
CATALOG_CHECKS: tuple[CatalogRuleCheck, ...] = tuple(
    mod.check for mod in _CATALOG_RULE_MODULES
)


def check_static_skill(
    skill: SkillDocument, config: CheckConfig, skill_rel: str
) -> Iterator[Diagnostic]:
    """Yield all single-skill deterministic static diagnostics for one skill."""
    for check in SINGLE_SKILL_CHECKS:
        yield from check(skill, config, skill_rel)


def check_static_catalog(
    skills: Sequence[SkillDocument], config: CheckConfig
) -> Iterator[Diagnostic]:
    """Yield all cross-skill deterministic static diagnostics for a catalog."""
    for check in CATALOG_CHECKS:
        yield from check(skills, config)


__all__ = [
    "CATALOG_CHECKS",
    "SINGLE_SKILL_CHECKS",
    "STATIC_RULE_META",
    "check_static_catalog",
    "check_static_skill",
    "find_unused_resources",
]
