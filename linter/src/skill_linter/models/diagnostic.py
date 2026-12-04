"""Diagnostic model representing a single lint finding."""

from __future__ import annotations

from dataclasses import dataclass

from skill_linter.models.severity import Severity


@dataclass(frozen=True)
class Diagnostic:
    rule: str
    severity: Severity
    message: str
    skill: str | None = None
    file: str | None = None
    line: int | None = None
