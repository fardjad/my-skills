"""Metadata model describing a deterministic lint rule."""

from __future__ import annotations

from dataclasses import dataclass

from skill_linter.models.severity import Severity


@dataclass(frozen=True)
class RuleMeta:
    id: str
    default_severity: Severity
    description: str
    max_severity: Severity | None = None
