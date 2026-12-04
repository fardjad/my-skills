"""Tests for batched LLM rule evaluation, verdict mapping, and static-prefix prompt stability."""

import asyncio
from pathlib import Path

import pytest

from skill_linter.config import CheckConfig
from skill_linter.models.llm import LlmEvaluation, LlmFinding, LlmVerdict
from skill_linter.models.severity import Severity
from skill_linter.parser import parse_skill_markdown
from skill_linter.rules.llm_rules import (
    LLM_RULE_DEFINITIONS,
    LLM_RULE_META,
    build_system_prompt,
    evaluate_skills_llm,
    load_llm_rule_definitions,
    parse_llm_rule_markdown,
)


class _FakeJudge:
    def __init__(self, evaluation: LlmEvaluation) -> None:
        self.evaluation = evaluation
        self.calls: list[tuple[str, str]] = []

    async def evaluate(
        self, system_prompt: str, user_prompt: str, *, skill_root: Path | None = None
    ) -> LlmEvaluation:
        self.calls.append((system_prompt, user_prompt))
        return self.evaluation


def _skill(folder: str, body: str):
    raw = f"---\nname: {folder}\ndescription: Use when testing LLM quality checks.\n---\n\n{body}"
    return parse_skill_markdown(
        raw,
        folder=folder,
        root=Path(f"/tmp/{folder}"),
        skill_file=Path(f"/tmp/{folder}/SKILL.md"),
        files=frozenset({"SKILL.md"}),
    )


def test_maps_llm_verdicts_and_drops_pass_and_not_applicable() -> None:
    fake = _FakeJudge(
        LlmEvaluation(
            findings=(
                LlmFinding(
                    rule_id="llm-actionable-recovery",
                    verdict=LlmVerdict.FAIL,
                    reason="Uses 'try again' without diagnostic steps",
                    suggestion="Document HTTP 401/503 recovery actions",
                    line=8,
                ),
                LlmFinding(
                    rule_id="llm-verifiable-steps",
                    verdict=LlmVerdict.NOT_APPLICABLE,
                    reason="Reference guideline, not a procedural runbook",
                ),
                LlmFinding(
                    rule_id="llm-clean-room-portability",
                    verdict=LlmVerdict.PASS,
                    reason="No machine-specific assumptions",
                ),
                LlmFinding(
                    rule_id="llm-deterministic-separation",
                    verdict=LlmVerdict.WARN,
                    reason="Inline curl pipeline could be a script",
                ),
            )
        )
    )

    diags = asyncio.run(evaluate_skills_llm([_skill("demo", "body\n")], CheckConfig(), fake))

    assert [(d.rule, d.severity, d.line) for d in diags] == [
        ("llm-actionable-recovery", Severity.ERROR, 8),
        ("llm-deterministic-separation", Severity.WARN, None),
    ]
    assert "suggestion: Document HTTP 401/503 recovery actions" in diags[0].message


def test_reuses_byte_identical_system_prompt_prefix_across_skills_for_kv_caching() -> None:
    fake = _FakeJudge(LlmEvaluation(findings=()))
    skills = [_skill("skill-a", "Step 1"), _skill("skill-b", "Step 2")]

    asyncio.run(evaluate_skills_llm(skills, CheckConfig(), fake))

    assert len(fake.calls) == 2
    assert fake.calls[0][0] == fake.calls[1][0]
    assert fake.calls[0][1] != fake.calls[1][1]


def test_skips_llm_call_when_all_llm_rules_are_disabled_in_config() -> None:
    fake = _FakeJudge(LlmEvaluation(findings=()))
    cfg = CheckConfig(rules={rule_id: Severity.OFF for rule_id in LLM_RULE_META})

    diags = asyncio.run(evaluate_skills_llm([_skill("demo", "body")], cfg, fake))

    assert diags == []
    assert fake.calls == []


def test_system_prompt_is_order_independent_for_stable_cache_prefix() -> None:
    p1 = build_system_prompt(["llm-verifiable-steps", "llm-actionable-recovery"])
    p2 = build_system_prompt(["llm-actionable-recovery", "llm-verifiable-steps"])

    assert p1 == p2


def test_prescriptive_opinions_rule_never_escalates_above_warn() -> None:
    fake = _FakeJudge(
        LlmEvaluation(
            findings=(
                LlmFinding(
                    rule_id="llm-prescriptive-opinions",
                    verdict=LlmVerdict.FAIL,
                    reason="Assumes Trunk-Based Development and pytest without stating it upfront.",
                    line=12,
                    suggestion="List workflow and stack assumptions explicitly in a Prerequisites section.",
                ),
            )
        )
    )

    diags = asyncio.run(evaluate_skills_llm([_skill("demo", "body\n")], CheckConfig(), fake))

    assert len(diags) == 1
    assert diags[0].rule == "llm-prescriptive-opinions"
    assert diags[0].severity is Severity.WARN
    assert diags[0].line == 12


def test_content_hash_cache_reuses_verdict_and_invalidates_on_edit(tmp_path: Path) -> None:
    fake = _FakeJudge(
        LlmEvaluation(
            findings=(
                LlmFinding(
                    rule_id="llm-actionable-recovery",
                    verdict=LlmVerdict.WARN,
                    reason="Missing timeout recovery.",
                ),
            )
        )
    )
    cache_dir = tmp_path / ".skill-linter-cache"
    skill_v1 = _skill("demo", "Step 1\n")

    d1 = asyncio.run(evaluate_skills_llm([skill_v1], CheckConfig(), fake, cache_dir=cache_dir))
    d2 = asyncio.run(evaluate_skills_llm([skill_v1], CheckConfig(), fake, cache_dir=cache_dir))
    assert len(fake.calls) == 1
    assert d1 == d2

    skill_v2 = _skill("demo", "Step 1\nStep 2\n")
    asyncio.run(evaluate_skills_llm([skill_v2], CheckConfig(), fake, cache_dir=cache_dir))
    assert len(fake.calls) == 2


def test_default_cache_dir_prefers_nearest_skill_linter_toml_over_git_root(tmp_path: Path) -> None:
    from skill_linter.llm.cache import default_cache_dir

    (tmp_path / ".git").mkdir()
    project = tmp_path / "skill-evaluation"
    skills_dir = project / ".agents" / "skills"
    skills_dir.mkdir(parents=True)
    (project / "skill-linter.toml").write_text("", encoding="utf-8")

    assert default_cache_dir(skills_dir) == project / ".skill-linter-cache"
    assert default_cache_dir(tmp_path / "other") == tmp_path / ".skill-linter-cache"

def test_every_built_in_llm_rule_loads_declarative_definition() -> None:
    llm_dir = Path(__file__).parent / "llm"
    assert {p.name for p in llm_dir.iterdir() if p.is_file()} == {
        f"{rule_id}.md" for rule_id in LLM_RULE_META
    }
    assert set(LLM_RULE_META) == {
        "llm-actionable-recovery",
        "llm-clean-room-portability",
        "llm-deterministic-separation",
        "llm-prescriptive-opinions",
        "llm-verifiable-steps",
    }
    assert LLM_RULE_META["llm-prescriptive-opinions"].max_severity is Severity.WARN
    for rule_id, definition in LLM_RULE_DEFINITIONS.items():
        assert definition.meta.id == rule_id
        assert definition.instructions
        assert f"### {rule_id}\n{definition.instructions}" in build_system_prompt([rule_id])


def test_parse_llm_rule_markdown_parses_frontmatter_and_body() -> None:
    rule = parse_llm_rule_markdown(
        "---\n"
        "id: llm-custom-check\n"
        "default_severity: error\n"
        "max_severity: warn\n"
        "description: 'LLM: Custom check description.'\n"
        "---\n\n"
        "Verify custom behavior.\n",
        source="llm-custom-check.md",
    )

    assert rule.meta.id == "llm-custom-check"
    assert rule.meta.default_severity is Severity.ERROR
    assert rule.meta.max_severity is Severity.WARN
    assert rule.meta.description == "LLM: Custom check description."
    assert rule.instructions == "Verify custom behavior."


@pytest.mark.parametrize(
    ("content", "expected_error"),
    [
        ("No frontmatter body", "missing YAML frontmatter"),
        ("---\nid: not-llm\ndefault_severity: warn\ndescription: x\n---\nBody\n", "must start with 'llm-'"),
        ("---\nid: llm-x\ndefault_severity: bogus\ndescription: x\n---\nBody\n", "invalid 'default_severity'"),
        ("---\nid: llm-x\ndefault_severity: warn\ndescription: x\nextra: 1\n---\nBody\n", "unknown frontmatter keys"),
        ("---\nid: llm-x\ndefault_severity: warn\ndescription: x\n---\n   \n", "instructions body must be non-empty"),
    ],
)
def test_parse_llm_rule_markdown_rejects_invalid_definitions(content: str, expected_error: str) -> None:
    with pytest.raises(ValueError, match=expected_error):
        parse_llm_rule_markdown(content, source="test.md")


def test_load_llm_rule_definitions_rejects_filename_id_mismatch(tmp_path: Path) -> None:
    (tmp_path / "llm-other.md").write_text(
        "---\nid: llm-expected\ndefault_severity: warn\ndescription: x\n---\nCheck things.\n",
        encoding="utf-8",
    )

    with pytest.raises(ValueError, match="must match filename 'llm-expected.md'"):
        load_llm_rule_definitions(tmp_path)
