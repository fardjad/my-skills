"""Severity value object for lint rules and diagnostics."""

from __future__ import annotations

from enum import StrEnum


class Severity(StrEnum):
    ERROR = "error"
    WARN = "warn"
    OFF = "off"
