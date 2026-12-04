"""Domain models for scalable skill activation-overlap detection."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum


class OverlapVerdict(StrEnum):
    DISJOINT = "disjoint"
    BOUNDARY_AMBIGUOUS = "boundary_ambiguous"
    REDUNDANT = "redundant"


@dataclass(frozen=True)
class OverlapJudgment:
    """Pairwise LLM adjudication for two skills' activation boundaries."""

    verdict: OverlapVerdict
    reason: str
    borderline_prompts: tuple[str, ...] = ()
    suggestion: str | None = None


@dataclass(frozen=True)
class RoutingProbeResult:
    """Empirical routing decision for one borderline user prompt."""

    prompt: str
    selected_skills: tuple[str, ...]
    ambiguous: bool = False
    rationale: str | None = None


@dataclass(frozen=True)
class OverlapSummary:
    """Observable execution summary for the 3-stage activation overlap check."""

    skills_evaluated: int
    embedding_model: str | None
    candidate_pairs: int
    routing_probes: int
    flagged_pairs: int
