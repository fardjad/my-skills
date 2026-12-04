"""Framework- and vendor-agnostic configuration model for LLM evaluation."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

ReasoningEffort = Literal["minimal", "low", "medium", "high", "xhigh", "max"]
VALID_REASONING_EFFORTS: frozenset[str] = frozenset(
    {"minimal", "low", "medium", "high", "xhigh", "max"}
)

DEFAULT_LLM_MODEL = "google/gemini-4-neon"
DEFAULT_EMBEDDING_MODEL = "openai/text-embedding-3-small"
DEFAULT_LLM_API_KEY_ENV = "LLM_API_KEY"
DEFAULT_LLM_REASONING_EFFORT: ReasoningEffort = "low"
DEFAULT_OVERLAP_TOP_K = 5
DEFAULT_OVERLAP_MIN_SIMILARITY = 0.55
DEFAULT_OVERLAP_LEXICAL_THRESHOLD = 0.25

_ALLOWED_FIELDS: frozenset[str] = frozenset(
    {
        "model",
        "embedding_model",
        "base_url",
        "api_key_env",
        "reasoning_effort",
        "temperature",
        "max_tokens",
        "timeout_seconds",
        "max_concurrency",
        "prompt_cache_key",
        "overlap_top_k",
        "overlap_min_similarity",
        "overlap_lexical_threshold",
        "overlap_routing_probe",
    }
)

@dataclass(frozen=True)
class LlmConfig:
    """Settings for an OpenAI-compatible LLM judge."""

    model: str = DEFAULT_LLM_MODEL
    embedding_model: str = DEFAULT_EMBEDDING_MODEL
    base_url: str | None = None
    api_key_env: str = DEFAULT_LLM_API_KEY_ENV
    reasoning_effort: ReasoningEffort | None = DEFAULT_LLM_REASONING_EFFORT
    temperature: float = 0.0
    max_tokens: int = 16384
    timeout_seconds: float = 60.0
    max_concurrency: int = 4
    prompt_cache_key: str = "skill-linter-rubric-v2"
    overlap_top_k: int = DEFAULT_OVERLAP_TOP_K
    overlap_min_similarity: float = DEFAULT_OVERLAP_MIN_SIMILARITY
    overlap_lexical_threshold: float = DEFAULT_OVERLAP_LEXICAL_THRESHOLD
    overlap_routing_probe: bool = True
    def __post_init__(self) -> None:
        if not self.model or not self.model.strip():
            raise ValueError("llm.model must be a non-empty string")
        if not self.embedding_model or not self.embedding_model.strip():
            raise ValueError("llm.embedding_model must be a non-empty string")
        if not self.api_key_env or not self.api_key_env.strip():
            raise ValueError("llm.api_key_env must be a non-empty string")
        if self.reasoning_effort is not None and self.reasoning_effort not in VALID_REASONING_EFFORTS:
            raise ValueError(
                f"llm.reasoning_effort must be one of {sorted(VALID_REASONING_EFFORTS)} or None"
            )
        if not (0.0 <= self.temperature <= 2.0):
            raise ValueError("llm.temperature must be between 0.0 and 2.0")
        if not (64 <= self.max_tokens <= 16384):
            raise ValueError("llm.max_tokens must be between 64 and 16384")
        if self.timeout_seconds <= 0.0:
            raise ValueError("llm.timeout_seconds must be > 0")
        if not (1 <= self.max_concurrency <= 32):
            raise ValueError("llm.max_concurrency must be between 1 and 32")
        if not self.prompt_cache_key or not self.prompt_cache_key.strip():
            raise ValueError("llm.prompt_cache_key must be a non-empty string")
        if not (1 <= self.overlap_top_k <= 50):
            raise ValueError("llm.overlap_top_k must be between 1 and 50")
        if not (-1.0 <= self.overlap_min_similarity <= 1.0):
            raise ValueError("llm.overlap_min_similarity must be between -1.0 and 1.0")
        if not (0.0 <= self.overlap_lexical_threshold <= 1.0):
            raise ValueError("llm.overlap_lexical_threshold must be between 0.0 and 1.0")

    @classmethod
    def from_mapping(cls, data: dict[str, Any]) -> LlmConfig:
        unknown = sorted(set(data) - _ALLOWED_FIELDS)
        if unknown:
            raise ValueError(f"Unknown llm config option(s): {', '.join(unknown)}")
        return cls(**data)
