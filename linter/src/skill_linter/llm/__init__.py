"""LLM judge port and lazy adapter factory (keeps concrete LLM frameworks out of core)."""

from __future__ import annotations

from skill_linter.llm.port import EmbeddingProvider, OverlapJudge, SkillJudge
from skill_linter.models.llm_config import LlmConfig


def create_judge(config: LlmConfig, *, api_key: str | None = None) -> SkillJudge:
    """Instantiate the default SkillJudge adapter lazily when LLM checks are enabled."""
    from skill_linter.llm.pydantic_ai_judge import PydanticAiJudge, build_model

    model = build_model(config, api_key=api_key)
    return PydanticAiJudge(
        model,
        reasoning_effort=config.reasoning_effort,
        temperature=config.temperature,
        max_tokens=config.max_tokens,
        timeout_seconds=config.timeout_seconds,
        prompt_cache_key=config.prompt_cache_key,
    )


def create_embedding_provider(
    config: LlmConfig, *, api_key: str | None = None
) -> EmbeddingProvider:
    """Instantiate the default OpenAI-compatible EmbeddingProvider lazily."""
    from skill_linter.llm.openai_embeddings import OpenAiEmbeddingProvider

    return OpenAiEmbeddingProvider.from_config(config, api_key=api_key)


__all__ = [
    "EmbeddingProvider",
    "OverlapJudge",
    "SkillJudge",
    "create_embedding_provider",
    "create_judge",
]
