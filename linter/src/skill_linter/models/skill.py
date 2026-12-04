"""SkillDocument model representing a parsed skill folder and its SKILL.md."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class SkillDocument:
    """Parsed representation of a single skill folder and its SKILL.md."""

    folder: str
    root: Path
    skill_file: Path
    raw: str
    has_frontmatter: bool
    frontmatter_raw: str | None
    frontmatter: dict[str, Any] | None
    yaml_error: str | None
    body: str
    files: frozenset[str] = field(default_factory=frozenset)

    @property
    def is_valid_yaml(self) -> bool:
        return self.has_frontmatter and self.frontmatter is not None and self.yaml_error is None

    def get_str(self, *keys: str) -> str:
        cur: Any = self.frontmatter
        for key in keys:
            if not isinstance(cur, dict) or key not in cur:
                return ""
            cur = cur[key]
        return cur.strip() if isinstance(cur, str) else ""

    def has_key(self, *keys: str) -> bool:
        cur: Any = self.frontmatter
        for key in keys:
            if not isinstance(cur, dict) or key not in cur:
                return False
            cur = cur[key]
        return True
