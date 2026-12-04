"""Pydantic AI adapter implementing SkillJudge over any OpenAI-compatible API."""

from __future__ import annotations

import os
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field
import pydantic_ai
from pydantic_ai import Agent, PromptedOutput, RunContext
from pydantic_ai.capabilities import Caching
from pydantic_ai.models import Model
from pydantic_ai.models.openai import OpenAIChatModel, OpenAIChatModelSettings
from pydantic_ai.providers.openai import OpenAIProvider

from skill_linter.files import read_skill_file_from_root
from skill_linter.models.llm import LlmEvaluation, LlmFinding, LlmVerdict
from skill_linter.models.overlap import OverlapJudgment, OverlapVerdict, RoutingProbeResult
from skill_linter.models.llm_config import LlmConfig

pydantic_ai.BANNER_ENABLED = False


class _FindingSchema(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    rule_id: str = Field(description="Exact rule id being evaluated.")
    verdict: LlmVerdict = Field(
        description="pass, warn, fail, or not_applicable when the rule does not apply to this skill."
    )
    reason: str = Field(min_length=1, description="Concise evidence-backed explanation.")
    suggestion: str | None = Field(
        default=None, description="Concrete edit to fix the issue, or null when passing/not_applicable."
    )
    line: int | None = Field(
        default=None, ge=1, description="Optional 1-based line number in SKILL.md."
    )


class _EvaluationSchema(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    findings: tuple[_FindingSchema, ...]

    def to_domain(self) -> LlmEvaluation:
        return LlmEvaluation(
            findings=tuple(
                LlmFinding(
                    rule_id=f.rule_id,
                    verdict=f.verdict,
                    reason=f.reason,
                    suggestion=f.suggestion,
                    line=f.line,
                )
                for f in self.findings
            )
        )


class _OverlapJudgmentSchema(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    verdict: OverlapVerdict = Field(
        description="disjoint, boundary_ambiguous, or redundant."
    )
    reason: str = Field(
        min_length=1,
        description="Concise explanation of why the two skill descriptions do or do not collide.",
    )
    borderline_prompts: list[str] = Field(
        default_factory=list,
        max_length=3,
        description=(
            "1 to 3 concrete realistic user prompts where an agent could not clearly tell which skill "
            "to activate. Empty list when verdict is disjoint."
        ),
    )
    suggestion: str | None = Field(
        default=None,
        description="Concrete description edit (e.g. scope boundary or 'not for X' clause), or null when disjoint.",
    )

    def to_domain(self) -> OverlapJudgment:
        return OverlapJudgment(
            verdict=self.verdict,
            reason=self.reason,
            borderline_prompts=tuple(p.strip() for p in self.borderline_prompts if p.strip()),
            suggestion=self.suggestion,
        )


class _RoutingProbeSchema(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    selected_skills: list[str] = Field(
        default_factory=list,
        description="Exact skill names that should activate for the user prompt (0, 1, or more).",
    )
    ambiguous: bool = Field(
        default=False,
        description="True when two or more candidate skills plausibly compete for this prompt without a clear winner.",
    )
    rationale: str | None = Field(
        default=None,
        description="Brief 1-sentence reason for the selection.",
    )

    def to_domain(self, prompt: str) -> RoutingProbeResult:
        return RoutingProbeResult(
            prompt=prompt,
            selected_skills=tuple(s.strip() for s in self.selected_skills if s.strip()),
            ambiguous=self.ambiguous,
            rationale=self.rationale,
        )


def build_model(config: LlmConfig, *, api_key: str | None = None) -> Model:
    """Build an OpenAI-compatible Pydantic AI model from vendor-neutral LlmConfig."""
    env_var = config.api_key_env
    resolved_key = api_key if api_key is not None else os.environ.get(env_var, "").strip()
    if not resolved_key:
        raise RuntimeError(
            f"Missing API key for LLM evaluation: set environment variable {env_var}."
        )

    provider = (
        OpenAIProvider(base_url=config.base_url, api_key=resolved_key)
        if config.base_url
        else OpenAIProvider(api_key=resolved_key)
    )
    return OpenAIChatModel(config.model, provider=provider)


class PydanticAiJudge:
    """Adapter delegating structured output, retries, and KV prompt caching to Pydantic AI.

    KV/token-cache optimizations:
    - Always attaches `Caching(messages=False)` so only the stable rubric prefix (instructions +
      tool definitions + output schema) is written to the provider KV cache and reused across every
      one-off skill run without paying cache-write fees on unique per-skill payloads.
    - Reuses one `Agent` per identical `system_prompt` (passing `skill_root` via `deps`) so the
      prefix stays byte-identical across the entire catalog.
    - Sets `openai_prompt_cache_key` for OpenAI-compatible sticky KV routing, `temperature=0.0`,
      and bounded `max_tokens`.
    """

    def __init__(
        self,
        model: Model,
        *,
        reasoning_effort: str | None = "low",
        temperature: float = 0.0,
        max_tokens: int = 16384,
        timeout_seconds: float = 60.0,
        prompt_cache_key: str = "skill-linter-rubric-v2",
        retries: int = 2,
    ) -> None:
        self._model = model
        self._retries = retries
        self._settings: OpenAIChatModelSettings = {
            "temperature": temperature,
            "max_tokens": max_tokens,
            "timeout": timeout_seconds,
            "openai_prompt_cache_key": prompt_cache_key,
        }
        if reasoning_effort is not None:
            self._settings["thinking"] = reasoning_effort  # type: ignore[typeddict-item]
        self._agents: dict[str, Agent[Path | None, _EvaluationSchema]] = {}
        self._overlap_agents: dict[str, Agent[None, _OverlapJudgmentSchema]] = {}
        self._routing_agents: dict[str, Agent[None, _RoutingProbeSchema]] = {}

    def _agent_for(self, system_prompt: str) -> Agent[Path | None, _EvaluationSchema]:
        agent = self._agents.get(system_prompt)
        if agent is None:
            agent = Agent(
                self._model,
                deps_type=Path | None,
                output_type=PromptedOutput(_EvaluationSchema),
                instructions=system_prompt,
                capabilities=[Caching(messages=False)],
                retries=self._retries,
            )

            @agent.tool
            def read_skill_file(ctx: RunContext[Path | None], relative_path: str) -> str:
                """Read a bundled text file (script, reference, or asset) inside the skill directory."""
                return read_skill_file_from_root(ctx.deps, relative_path)

            self._agents[system_prompt] = agent
        return agent

    async def evaluate(
        self,
        system_prompt: str,
        user_prompt: str,
        *,
        skill_root: Path | None = None,
    ) -> LlmEvaluation:
        agent = self._agent_for(system_prompt)
        result = await agent.run(user_prompt, deps=skill_root, model_settings=self._settings)
        return result.output.to_domain()

    def _overlap_agent_for(self, system_prompt: str) -> Agent[None, _OverlapJudgmentSchema]:
        agent = self._overlap_agents.get(system_prompt)
        if agent is None:
            agent = Agent(
                self._model,
                output_type=PromptedOutput(_OverlapJudgmentSchema),
                instructions=system_prompt,
                capabilities=[Caching(messages=False)],
                retries=self._retries,
            )
            self._overlap_agents[system_prompt] = agent
        return agent

    def _routing_agent_for(self, system_prompt: str) -> Agent[None, _RoutingProbeSchema]:
        agent = self._routing_agents.get(system_prompt)
        if agent is None:
            agent = Agent(
                self._model,
                output_type=PromptedOutput(_RoutingProbeSchema),
                instructions=system_prompt,
                capabilities=[Caching(messages=False)],
                retries=self._retries,
            )
            self._routing_agents[system_prompt] = agent
        return agent

    async def judge_overlap(
        self,
        system_prompt: str,
        user_prompt: str,
    ) -> OverlapJudgment:
        agent = self._overlap_agent_for(system_prompt)
        result = await agent.run(user_prompt, model_settings=self._settings)
        return result.output.to_domain()

    async def probe_routing(
        self,
        system_prompt: str,
        user_prompt: str,
    ) -> RoutingProbeResult:
        agent = self._routing_agent_for(system_prompt)
        result = await agent.run(user_prompt, model_settings=self._settings)
        return result.output.to_domain(prompt=user_prompt)
