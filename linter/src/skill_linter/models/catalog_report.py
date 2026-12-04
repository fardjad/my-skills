"""CatalogReport model aggregating diagnostics for a lint run."""

from __future__ import annotations

from dataclasses import dataclass

from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.overlap import OverlapSummary
from skill_linter.models.severity import Severity


@dataclass(frozen=True)
class CatalogReport:
    diagnostics: tuple[Diagnostic, ...]
    skill_count: int
    skills: tuple[str, ...] = ()
    overlap_summary: OverlapSummary | None = None

    @property
    def errors(self) -> int:
        return sum(1 for d in self.diagnostics if d.severity is Severity.ERROR)

    @property
    def warnings(self) -> int:
        return sum(1 for d in self.diagnostics if d.severity is Severity.WARN)

    def has_failures(
        self,
        *,
        strict: bool = False,
        advisory_warning_rules: frozenset[str] = frozenset(),
    ) -> bool:
        if self.errors > 0:
            return True
        if not strict:
            return False
        return any(
            d.severity is Severity.WARN and d.rule not in advisory_warning_rules
            for d in self.diagnostics
        )
