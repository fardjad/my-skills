"""Tests for dotenv discovery precedence and environment loading."""

from __future__ import annotations

from pathlib import Path

from skill_linter.dotenv_loader import load_cli_dotenv, resolve_dotenv_path


def test_resolve_prefers_target_dotenv_over_cwd_and_fallback(tmp_path: Path) -> None:
    target_project = tmp_path / "target-project"
    target_skills = target_project / "skills" / "demo"
    target_skills.mkdir(parents=True)
    target_env = target_project / ".env"
    target_env.write_text("LLM_MODEL=from-target\n", encoding="utf-8")

    cwd_dir = tmp_path / "cwd-project"
    cwd_dir.mkdir()
    (cwd_dir / ".env").write_text("LLM_MODEL=from-cwd\n", encoding="utf-8")

    fallback_env = tmp_path / "fallback.env"
    fallback_env.write_text("LLM_MODEL=from-fallback\n", encoding="utf-8")

    resolved = resolve_dotenv_path(
        target_skills,
        cwd=cwd_dir,
        fallback_dotenv=fallback_env,
    )

    assert resolved == target_env.resolve()


def test_resolve_uses_cwd_dotenv_when_target_has_none(tmp_path: Path) -> None:
    target_project = tmp_path / "target-project"
    (target_project / ".git").mkdir(parents=True)
    target_skills = target_project / "skills"
    target_skills.mkdir()

    cwd_dir = tmp_path / "cwd-project"
    cwd_dir.mkdir()
    cwd_env = cwd_dir / ".env"
    cwd_env.write_text("LLM_MODEL=from-cwd\n", encoding="utf-8")

    fallback_env = tmp_path / "fallback.env"
    fallback_env.write_text("LLM_MODEL=from-fallback\n", encoding="utf-8")

    resolved = resolve_dotenv_path(
        target_skills,
        cwd=cwd_dir,
        fallback_dotenv=fallback_env,
    )

    assert resolved == cwd_env.resolve()


def test_resolve_falls_back_to_repo_dotenv_when_target_and_cwd_have_none(tmp_path: Path) -> None:
    target_project = tmp_path / "target-project"
    (target_project / ".git").mkdir(parents=True)
    target_skills = target_project / "skills"
    target_skills.mkdir()

    cwd_dir = tmp_path / "other-cwd"
    (cwd_dir / ".git").mkdir(parents=True)

    fallback_env = tmp_path / "repo" / ".env"
    fallback_env.parent.mkdir()
    fallback_env.write_text("LLM_MODEL=from-repo\n", encoding="utf-8")

    resolved = resolve_dotenv_path(
        target_skills,
        cwd=cwd_dir,
        fallback_dotenv=fallback_env,
    )

    assert resolved == fallback_env


def test_resolve_stops_walking_at_git_root(tmp_path: Path) -> None:
    (tmp_path / ".env").write_text("LLM_MODEL=parent-leak\n", encoding="utf-8")
    nested_repo = tmp_path / "nested-repo"
    (nested_repo / ".git").mkdir(parents=True)
    skills_dir = nested_repo / "skills"
    skills_dir.mkdir()

    fallback_env = tmp_path / "repo-fallback" / ".env"
    fallback_env.parent.mkdir()
    fallback_env.write_text("LLM_MODEL=from-fallback\n", encoding="utf-8")

    resolved = resolve_dotenv_path(
        skills_dir,
        cwd=nested_repo,
        fallback_dotenv=fallback_env,
    )

    assert resolved == fallback_env


def test_load_cli_dotenv_preserves_existing_env_vars_and_does_not_merge_fallback(
    tmp_path: Path,
) -> None:
    target_project = tmp_path / "target-project"
    target_project.mkdir()
    (target_project / ".env").write_text(
        "LLM_MODEL=target-model\nLLM_BASE_URL=https://target.example/v1\n",
        encoding="utf-8",
    )

    fallback_env = tmp_path / "repo" / ".env"
    fallback_env.parent.mkdir()
    fallback_env.write_text(
        "LLM_MODEL=repo-model\nLLM_API_KEY=repo-only-key\n",
        encoding="utf-8",
    )

    env: dict[str, str] = {"LLM_MODEL": "explicit-shell-model"}
    loaded = load_cli_dotenv(
        target_project,
        cwd=target_project,
        fallback_dotenv=fallback_env,
        environ=env,
    )

    assert loaded == (target_project / ".env").resolve()
    assert env["LLM_MODEL"] == "explicit-shell-model"
    assert env["LLM_BASE_URL"] == "https://target.example/v1"
    assert "LLM_API_KEY" not in env
