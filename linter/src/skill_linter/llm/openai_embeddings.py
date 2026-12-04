"""OpenAI-compatible embedding adapter for Stage-1 skill overlap candidate recall."""

from __future__ import annotations

import os
from typing import Sequence

from openai import AsyncOpenAI

from skill_linter.models.llm_config import LlmConfig


class OpenAiEmbeddingProvider:
    """Computes dense embeddings via an OpenAI-compatible `/embeddings` endpoint."""

    def __init__(
        self,
        *,
        model: str,
        api_key: str,
        base_url: str | None = None,
        timeout_seconds: float = 60.0,
    ) -> None:
        self._model = model
        self._client = AsyncOpenAI(
            api_key=api_key,
            base_url=base_url,
            timeout=timeout_seconds,
        )

    @classmethod
    def from_config(
        cls,
        config: LlmConfig,
        *,
        api_key: str | None = None,
    ) -> OpenAiEmbeddingProvider:
        env_var = config.api_key_env
        resolved_key = api_key if api_key is not None else os.environ.get(env_var, "").strip()
        if not resolved_key:
            raise RuntimeError(
                f"Missing API key for LLM evaluation: set environment variable {env_var}."
            )
        return cls(
            model=config.embedding_model,
            api_key=resolved_key,
            base_url=config.base_url,
            timeout_seconds=config.timeout_seconds,
        )

    async def embed(self, texts: Sequence[str]) -> list[tuple[float, ...]]:
        if not texts:
            return []
        response = await self._client.embeddings.create(
            model=self._model,
            input=list(texts),
        )
        ordered = sorted(response.data, key=lambda item: item.index)
        return [tuple(float(v) for v in item.embedding) for item in ordered]
