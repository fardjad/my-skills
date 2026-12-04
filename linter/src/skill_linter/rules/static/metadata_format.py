"""Rule: metadata-format — metadata maps string keys to string values."""

from __future__ import annotations

from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument

RULE = RuleMeta(
    "metadata-format",
    Severity.WARN,
    "Spec: metadata maps string keys to string values.",
)


def check(skill: SkillDocument, _config: CheckConfig, skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.is_valid_yaml:
        return
    fm = skill.frontmatter or {}
    if "metadata" not in fm:
        return
    meta = fm.get("metadata")
    ok = isinstance(meta, dict) and all(
        isinstance(k, str) and isinstance(v, str) for k, v in meta.items()
    )
    if not ok:
        yield Diagnostic(
            rule=RULE.id,
            severity=RULE.default_severity,
            message='metadata must map string keys to string values (quote numbers, e.g. version: "1.0")',
            skill=skill.folder,
            file=skill_rel,
        )
