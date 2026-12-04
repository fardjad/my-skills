"""Tests for the Pydantic AI judge adapter using in-memory TestModel (no network calls)."""

import asyncio

from pydantic_ai.models.test import TestModel
import pytest

from skill_linter.llm.pydantic_ai_judge import PydanticAiJudge, build_model
from skill_linter.models.llm import LlmEvaluation
from skill_linter.models.llm_config import LlmConfig
from skill_linter.models.overlap import OverlapJudgment, OverlapVerdict, RoutingProbeResult


def test_pydantic_ai_judge_returns_validated_evaluation_and_reuses_agent_per_prefix() -> None:
    judge = PydanticAiJudge(TestModel(custom_output_text='{"findings": []}'))

    ev1 = asyncio.run(judge.evaluate("static rubric", "skill A"))
    ev2 = asyncio.run(judge.evaluate("static rubric", "skill B"))

    assert isinstance(ev1, LlmEvaluation)
    assert isinstance(ev2, LlmEvaluation)
    assert len(judge._agents) == 1


def test_build_model_fails_clearly_when_api_key_missing(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("LLM_API_KEY", raising=False)

    with pytest.raises(RuntimeError, match="LLM_API_KEY"):
        build_model(LlmConfig())


def test_build_model_forwards_base_url() -> None:
    model = build_model(
        LlmConfig(base_url="https://api.example.test/v1"),
        api_key="test-key",
    )

    assert model.base_url.rstrip("/") == "https://api.example.test/v1"


def test_pydantic_ai_banner_is_disabled() -> None:
    import pydantic_ai

    assert pydantic_ai.BANNER_ENABLED is False


def test_pydantic_ai_judge_sets_reasoning_effort_in_model_settings() -> None:
    judge = PydanticAiJudge(TestModel(), reasoning_effort="medium")
    assert judge._settings["thinking"] == "medium"

    judge_off = PydanticAiJudge(TestModel(), reasoning_effort=None)
    assert "thinking" not in judge_off._settings


def test_llm_config_defaults_embedding_model() -> None:
    cfg = LlmConfig()
    assert cfg.embedding_model == "openai/text-embedding-3-small"


def test_pydantic_ai_judge_overlap_and_routing_probe_return_domain_models() -> None:
    overlap_judge = PydanticAiJudge(
        TestModel(
            custom_output_text=(
                '{"verdict":"boundary_ambiguous","reason":"Both handle docs",'
                '"borderline_prompts":["Clean up README"],"suggestion":"Exclude READMEs"}'
            )
        )
    )
    judgment = asyncio.run(overlap_judge.judge_overlap("overlap rubric", "pair payload"))
    assert isinstance(judgment, OverlapJudgment)
    assert judgment.verdict is OverlapVerdict.BOUNDARY_AMBIGUOUS
    assert judgment.borderline_prompts == ("Clean up README",)

    routing_judge = PydanticAiJudge(
        TestModel(
            custom_output_text='{"selected_skills":["a","b"],"ambiguous":true,"rationale":"Both match"}'
        )
    )
    probe = asyncio.run(routing_judge.probe_routing("router rubric", "User request: Clean up README"))
    assert isinstance(probe, RoutingProbeResult)
    assert probe.selected_skills == ("a", "b")
    assert probe.ambiguous is True
