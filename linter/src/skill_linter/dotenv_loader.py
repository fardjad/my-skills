"""Dotenv discovery and loading with target-project priority and repo fallback."""

from __future__ import annotations

import os
from pathlib import Path
from typing import MutableMapping

from dotenv import dotenv_values

_REPO_ROOT_MARKERS = (".env", ".env.example", "justfile")


def _find_nearest_dotenv(start: Path) -> Path | None:
    """Walk up from `start` to find the nearest `.env` file, stopping at repo root."""
    current = start.resolve()
    if current.is_file():
        current = current.parent
    for directory in (current, *current.parents):
        candidate = directory / ".env"
        if candidate.is_file():
            return candidate
        if (directory / ".git").exists():
            break
    return None


def _default_repo_dotenv(package_file: Path | None = None) -> Path | None:
    """Return the `.env` file in the repository containing this package, if installed from a checkout."""
    anchor = (package_file or Path(__file__)).resolve()
    # Editable / source checkout layout: <repo>/linter/src/skill_linter/dotenv_loader.py
    for parent in anchor.parents:
        candidate = parent / ".env"
        if candidate.is_file() and (parent / "linter" / "pyproject.toml").is_file():
            return candidate
    return None


def resolve_dotenv_path(
    target: Path | None = None,
    *,
    cwd: Path | None = None,
    fallback_dotenv: Path | None = None,
) -> Path | None:
    """Select the single `.env` file to load for an invocation.

    Precedence:
    1. Nearest `.env` walking up from `target` (stopped at `.git`), if `target` is given.
    2. Nearest `.env` walking up from `cwd` (stopped at `.git`).
    3. `fallback_dotenv` (typically the `.env` in the repo where `skill-linter` lives).
    """
    if target is not None:
        found = _find_nearest_dotenv(target)
        if found is not None:
            return found

    work_dir = cwd if cwd is not None else Path.cwd()
    found = _find_nearest_dotenv(work_dir)
    if found is not None:
        return found

    if fallback_dotenv is not None and fallback_dotenv.is_file():
        return fallback_dotenv
    return None


def load_cli_dotenv(
    target: Path | None = None,
    *,
    cwd: Path | None = None,
    fallback_dotenv: Path | None = None,
    environ: MutableMapping[str, str] | None = None,
) -> Path | None:
    """Load the resolved `.env` into `environ` without overriding already-set variables."""
    resolved_fallback = (
        fallback_dotenv if fallback_dotenv is not None else _default_repo_dotenv()
    )
    dotenv_path = resolve_dotenv_path(
        target,
        cwd=cwd,
        fallback_dotenv=resolved_fallback,
    )
    if dotenv_path is None:
        return None

    env = environ if environ is not None else os.environ
    for key, value in dotenv_values(dotenv_path).items():
        if value is not None and key not in env:
            env[key] = value
    return dotenv_path
