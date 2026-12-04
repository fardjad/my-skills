"""Domain models for structured LLM rule evaluations (framework-agnostic dataclasses)."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum


class LlmVerdict(StrEnum):
    PASS = "pass"
    WARN = "warn"
    FAIL = "fail"
    NOT_APPLICABLE = "not_applicable"


@dataclass(frozen=True)
class LlmFinding:
    """Single rule evaluation emitted by an LLM judge (weak entity of LlmEvaluation)."""

    rule_id: str
    verdict: LlmVerdict
    reason: str
    suggestion: str | None = None
    line: int | None = None


@dataclass(frozen=True)
class LlmEvaluation:
    """Batched structured output returned by an LLM judge for one skill."""

    findings: tuple[LlmFinding, ...]
