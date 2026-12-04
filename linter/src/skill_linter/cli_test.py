"""End-to-end CLI tests covering check, stats, config overrides, and exit codes."""

import json
from pathlib import Path

import pytest

from skill_linter.cli import main


def _write_skill(root: Path, folder: str, description: str, body: str = "") -> Path:
    skill_dir = root / folder
    skill_dir.mkdir(parents=True)
    (skill_dir / "SKILL.md").write_text(
        f"---\nname: {folder}\ndescription: {description}\n---\n\n{body}",
        encoding="utf-8",
    )
    return skill_dir


def test_check_command_json_and_strict_exit_codes(
    tmp_path: Path, capsys, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SKILL_LINTER_DISABLE_LLM", "1")
    _write_skill(
        tmp_path,
        "warn-only",
        "Use when testing warning exit codes.",
        body="See /Users/alice/local/file.txt\n",
    )

    code_default = main(["check", str(tmp_path), "--format", "json"])
    payload = json.loads(capsys.readouterr().out)
    code_strict = main(["check", str(tmp_path), "--strict"])
    capsys.readouterr()

    assert code_default == 0
    assert code_strict == 1
    assert payload["warnings"] == 1
    assert payload["diagnostics"][0]["rule"] == "no-local-paths"


def test_check_command_honors_toml_rule_overrides(
    tmp_path: Path, capsys, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SKILL_LINTER_DISABLE_LLM", "1")
    _write_skill(
        tmp_path,
        "warn-only",
        "Use when testing config overrides.",
        body="See /Users/alice/local/file.txt\n",
    )
    cfg = tmp_path / "skill-linter.toml"
    cfg.write_text('[skill-linter.rules]\nno-local-paths = "off"\n', encoding="utf-8")

    code = main(["check", str(tmp_path), "--strict", "--config", str(cfg)])
    capsys.readouterr()

    assert code == 0


def test_check_runs_llm_by_default_and_errors_cleanly_without_api_key(
    tmp_path: Path, capsys, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("SKILL_LINTER_DISABLE_LLM", raising=False)
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.setattr("skill_linter.cli.load_cli_dotenv", lambda *_args, **_kwargs: None)
    _write_skill(tmp_path, "good-skill", "Use when checking missing API key error handling.")

    code = main(["check", str(tmp_path)])
    err = capsys.readouterr().err

    assert code == 2
    assert "LLM_API_KEY" in err


def test_check_disables_llm_when_env_var_is_set(
    tmp_path: Path, capsys, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SKILL_LINTER_DISABLE_LLM", "1")
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    _write_skill(tmp_path, "good-skill", "Use when checking env-based LLM opt-out.")

    code = main(["check", str(tmp_path)])
    capsys.readouterr()

    assert code == 0
def test_stats_command_reports_three_stage_budgets(tmp_path: Path, capsys) -> None:
    skill_dir = _write_skill(
        tmp_path,
        "good-skill",
        "Use when checking three-stage progressive loading token budgets.",
        body="See `scripts/helper.py`.\n",
    )
    (skill_dir / "scripts").mkdir()
    (skill_dir / "scripts" / "helper.py").write_text("print('ok')\n", encoding="utf-8")

    code = main(["stats", str(tmp_path), "--format", "json"])
    payload = json.loads(capsys.readouterr().out)

    assert code == 0
    assert payload["skill_count"] == 1
    assert payload["skills"][0]["stage3_resources"]["file_count"] == 1
    assert payload["skills"][0]["stage3_resources"]["unused_files"] == []


def test_strict_mode_treats_llm_warnings_as_advisory_but_fails_on_llm_errors(
    tmp_path: Path, capsys, monkeypatch: pytest.MonkeyPatch
) -> None:
    from skill_linter.models.llm import LlmEvaluation, LlmFinding, LlmVerdict

    class _StubJudge:
        def __init__(self, verdict: LlmVerdict) -> None:
            self.verdict = verdict

        async def evaluate(self, system_prompt: str, user_prompt: str, *, skill_root: Path | None = None):
            return LlmEvaluation(
                findings=(
                    LlmFinding(
                        rule_id="llm-actionable-recovery",
                        verdict=self.verdict,
                        reason="Sample LLM finding.",
                    ),
                )
            )

    _write_skill(
        tmp_path,
        "clean-skill",
        "Use when verifying strict advisory behavior.",
        body="# Clean skill\n",
    )
    monkeypatch.delenv("SKILL_LINTER_DISABLE_LLM", raising=False)

    monkeypatch.setattr("skill_linter.cli.create_judge", lambda cfg: _StubJudge(LlmVerdict.WARN))
    code_warn = main(["check", str(tmp_path), "--strict", "--no-cache", "--format", "json"])
    payload_warn = json.loads(capsys.readouterr().out)
    assert code_warn == 0
    assert payload_warn["warnings"] == 1
    assert payload_warn["diagnostics"][0]["rule"] == "llm-actionable-recovery"

    monkeypatch.setattr("skill_linter.cli.create_judge", lambda cfg: _StubJudge(LlmVerdict.FAIL))
    code_fail = main(["check", str(tmp_path), "--strict", "--no-cache", "--format", "json"])
    payload_fail = json.loads(capsys.readouterr().out)
    assert code_fail == 1
    assert payload_fail["errors"] == 1
