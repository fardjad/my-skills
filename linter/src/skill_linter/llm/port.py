"""Domain port (Protocol) isolating LLM rule evaluation from any concrete provider/framework."""

from __future__ import annotations

from pathlib import Path
from typing import Protocol, Sequence

from skill_linter.models.llm import LlmEvaluation
from skill_linter.models.overlap import OverlapJudgment, RoutingProbeResult

class SkillJudge(Protocol):
    """Port for running a structured LLM evaluation over a static rubric and per-skill payload."""

    async def evaluate(
        self,
        system_prompt: str,
        user_prompt: str,
        *,
        skill_root: Path | None = None,
    ) -> LlmEvaluation: ...


class EmbeddingProvider(Protocol):
    """Port for computing dense text embeddings for Stage-1 candidate recall."""

    async def embed(self, texts: Sequence[str]) -> list[tuple[float, ...]]: ...


class OverlapJudge(Protocol):
    """Port for Stage-2 pairwise overlap adjudication and Stage-3 empirical routing probes."""

    async def judge_overlap(
        self,
        system_prompt: str,
        user_prompt: str,
    ) -> OverlapJudgment: ...

    async def probe_routing(
        self,
        system_prompt: str,
        user_prompt: str,
    ) -> RoutingProbeResult: ...
