"""Skill folder discovery and SKILL.md frontmatter parsing."""

from __future__ import annotations

from pathlib import Path
import re
from typing import Any

import yaml

from skill_linter.files import is_ignored_skill_path
from skill_linter.models import SkillDocument

_FRONTMATTER_RE = re.compile(r"\A---[ \t]*\n(.*?)\n---[ \t]*(?:\n|\Z)", re.DOTALL)


def parse_skill_markdown(
    text: str,
    *,
    folder: str,
    root: Path,
    skill_file: Path,
    files: frozenset[str] = frozenset(),
) -> SkillDocument:
    """Parse a SKILL.md string into an immutable SkillDocument."""
    lf_text = text.replace("\r\n", "\n").replace("\r", "\n")
    match = _FRONTMATTER_RE.match(lf_text)
    if not match:
        return SkillDocument(
            folder=folder,
            root=root,
            skill_file=skill_file,
            raw=lf_text,
            has_frontmatter=False,
            frontmatter_raw=None,
            frontmatter=None,
            yaml_error=None,
            body=lf_text,
            files=files,
        )

    fm_raw = match.group(1)
    body = lf_text[match.end() :]
    parsed: dict[str, Any] | None = None
    yaml_error: str | None = None
    try:
        loaded = yaml.safe_load(fm_raw)
        if isinstance(loaded, dict):
            parsed = loaded
        else:
            yaml_error = "expected a YAML mapping"
    except yaml.YAMLError as exc:
        yaml_error = str(exc).splitlines()[0]

    return SkillDocument(
        folder=folder,
        root=root,
        skill_file=skill_file,
        raw=lf_text,
        has_frontmatter=True,
        frontmatter_raw=fm_raw,
        frontmatter=parsed,
        yaml_error=yaml_error,
        body=body,
        files=files,
    )


def list_skill_files(skill_dir: Path) -> frozenset[str]:
    """Return posix paths of non-ignored files inside a skill directory, relative to it."""
    result: set[str] = set()
    for path in skill_dir.rglob("*"):
        if not path.is_file():
            continue
        rel = path.relative_to(skill_dir)
        if is_ignored_skill_path(rel):
            continue
        result.add(rel.as_posix())
    return frozenset(result)


def load_skill_dir(skill_dir: Path) -> SkillDocument | None:
    """Load a single skill directory. Returns None if SKILL.md is missing."""
    skill_file = skill_dir / "SKILL.md"
    if not skill_file.is_file():
        return None
    raw = skill_file.read_text(encoding="utf-8")
    files = list_skill_files(skill_dir)
    return parse_skill_markdown(
        raw,
        folder=skill_dir.name,
        root=skill_dir,
        skill_file=skill_file,
        files=files,
    )


def discover_skill_dirs(target: Path) -> list[Path]:
    """Discover skill directories from either a single skill folder or a catalog root.

    - If `target` contains `SKILL.md`, returns `[target]`.
    - Otherwise returns sorted immediate subdirectories that are not hidden (`.`-prefixed).
    """
    resolved = target.resolve()
    if (resolved / "SKILL.md").is_file():
        return [resolved]
    if not resolved.is_dir():
        return []
    return sorted(
        entry for entry in resolved.iterdir() if entry.is_dir() and not entry.name.startswith(".")
    )
