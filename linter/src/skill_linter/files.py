"""Shared skill-directory file classification and safe read helpers."""

from __future__ import annotations

from pathlib import Path
import re

RESOURCE_PREFIX_RE = re.compile(r"^(?:references|scripts|assets)/")
IGNORED_DIR_NAMES: frozenset[str] = frozenset({"__pycache__", ".pytest_cache", ".mypy_cache"})
IGNORED_FILE_NAMES: frozenset[str] = frozenset({".DS_Store"})
IGNORED_FILE_SUFFIXES: frozenset[str] = frozenset({".pyc", ".pyo"})
MAX_TOOL_READ_BYTES = 32 * 1024


def is_resource_path(rel_path: str) -> bool:
    """Return True if a skill-relative posix path lives under references/, scripts/, or assets/."""
    return bool(RESOURCE_PREFIX_RE.match(rel_path))


def is_ignored_skill_path(rel_path: Path) -> bool:
    """Return True for transient cache/OS artifacts inside a skill directory."""
    if any(part in IGNORED_DIR_NAMES for part in rel_path.parts[:-1]):
        return True
    if rel_path.name in IGNORED_FILE_NAMES:
        return True
    return rel_path.suffix in IGNORED_FILE_SUFFIXES


def is_binary_bytes(raw: bytes) -> bool:
    """Heuristic binary check: NUL byte within the first 8 KiB."""
    return b"\x00" in raw[:8192]


def is_protected_dotenv(name: str) -> bool:
    """Return True for real dotenv filenames (never .example schemas)."""
    return name.startswith(".env") and not name.endswith(".example")


def read_skill_file_from_root(
    skill_root: Path | None,
    relative_path: str,
    *,
    max_bytes: int = MAX_TOOL_READ_BYTES,
) -> str:
    """Read a UTF-8 text file strictly inside `skill_root` with 1-based line numbers."""
    if skill_root is None:
        return "Error: no skill directory is available for this evaluation."

    raw_path = Path(relative_path)
    if raw_path.is_absolute():
        return f"Error: path must be relative to the skill directory (got {relative_path!r})."

    root = skill_root.resolve()
    candidate = (root / raw_path).resolve()
    if not candidate.is_relative_to(root):
        return f"Error: path escapes the skill directory ({relative_path!r})."

    if is_protected_dotenv(candidate.name):
        return f"Error: reading dotenv file {relative_path!r} is forbidden."

    if not candidate.exists():
        return f"Error: file not found: {relative_path!r}."
    if not candidate.is_file():
        return f"Error: not a regular file: {relative_path!r}."

    try:
        raw_bytes = candidate.read_bytes()
    except OSError as exc:
        return f"Error: could not read {relative_path!r}: {exc}"

    if is_binary_bytes(raw_bytes):
        return f"Error: {relative_path!r} is a binary file ({len(raw_bytes)} bytes)."

    truncated = len(raw_bytes) > max_bytes
    data = raw_bytes[:max_bytes]
    try:
        text = data.decode("utf-8")
    except UnicodeDecodeError:
        return f"Error: {relative_path!r} is not valid UTF-8 text."

    numbered = "\n".join(f"{idx}: {line}" for idx, line in enumerate(text.splitlines(), start=1))
    if truncated:
        numbered += f"\n... (truncated at {max_bytes} bytes of {len(raw_bytes)} total)"
    return numbered
