"""Inline HTML comment suppression parsing for SKILL.md."""

from __future__ import annotations

from dataclasses import dataclass, field
import re
from typing import Collection

from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument
from skill_linter.text import strip_fenced_code

SUPPRESSION_RULE_META: dict[str, RuleMeta] = {
    "invalid-suppression": RuleMeta(
        "invalid-suppression",
        Severity.WARN,
        "Inline skill-linter-disable comments use valid rule IDs and include a `-- reason`.",
    ),
}

_DIRECTIVE_RE = re.compile(
    r"<!--\s*skill-linter-disable(?P<next>-next-line)?\s*:(?P<body>.*?)-->"
)


@dataclass(frozen=True)
class SkillSuppressions:
    """Parsed inline suppressions for a single skill's SKILL.md."""

    skill_rules: frozenset[str] = frozenset()
    line_rules: dict[int, frozenset[str]] = field(default_factory=dict)

    def is_suppressed(self, diag: Diagnostic) -> bool:
        if diag.rule == "invalid-suppression":
            return False
        if diag.rule in self.skill_rules:
            return True
        if diag.line is not None and diag.file.endswith("/SKILL.md"):
            return diag.rule in self.line_rules.get(diag.line, ())
        return False


def parse_suppressions(
    skill: SkillDocument,
    valid_rules: Collection[str],
    skill_rel: str,
) -> tuple[SkillSuppressions, list[Diagnostic]]:
    """Parse `<!-- skill-linter-disable... -->` comments outside fenced code blocks."""
    skill_rules: set[str] = set()
    line_rules: dict[int, set[str]] = {}
    diagnostics: list[Diagnostic] = []

    text = strip_fenced_code(skill.raw)
    for line_no, line in enumerate(text.splitlines(), start=1):
        for match in _DIRECTIVE_RE.finditer(line):
            is_next_line = match.group("next") is not None
            body = match.group("body").strip()
            if "--" not in body:
                diagnostics.append(
                    Diagnostic(
                        rule="invalid-suppression",
                        severity=SUPPRESSION_RULE_META["invalid-suppression"].default_severity,
                        message="inline suppression must include a reason after '--'",
                        skill=skill.folder,
                        file=skill_rel,
                        line=line_no,
                    )
                )
                continue

            rules_part, reason = body.split("--", 1)
            if not reason.strip():
                diagnostics.append(
                    Diagnostic(
                        rule="invalid-suppression",
                        severity=SUPPRESSION_RULE_META["invalid-suppression"].default_severity,
                        message="inline suppression reason after '--' must not be empty",
                        skill=skill.folder,
                        file=skill_rel,
                        line=line_no,
                    )
                )
                continue

            rule_ids = [r.strip() for r in rules_part.split(",") if r.strip()]
            if not rule_ids:
                diagnostics.append(
                    Diagnostic(
                        rule="invalid-suppression",
                        severity=SUPPRESSION_RULE_META["invalid-suppression"].default_severity,
                        message="inline suppression must specify at least one rule ID",
                        skill=skill.folder,
                        file=skill_rel,
                        line=line_no,
                    )
                )
                continue

            valid_found: list[str] = []
            for rule_id in rule_ids:
                if rule_id not in valid_rules:
                    diagnostics.append(
                        Diagnostic(
                            rule="invalid-suppression",
                            severity=SUPPRESSION_RULE_META["invalid-suppression"].default_severity,
                            message=f"unknown rule '{rule_id}' in inline suppression",
                            skill=skill.folder,
                            file=skill_rel,
                            line=line_no,
                        )
                    )
                else:
                    valid_found.append(rule_id)

            if valid_found:
                if is_next_line:
                    line_rules.setdefault(line_no + 1, set()).update(valid_found)
                else:
                    skill_rules.update(valid_found)

    return (
        SkillSuppressions(
            skill_rules=frozenset(skill_rules),
            line_rules={ln: frozenset(ids) for ln, ids in line_rules.items()},
        ),
        diagnostics,
    )
