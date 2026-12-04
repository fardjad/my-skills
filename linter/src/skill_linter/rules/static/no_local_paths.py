"""Rule: no-local-paths — SKILL.md and text resources avoid author-machine local home paths.

Inspired by Uber Engineering, "How Uber Evals 1 Million Agent Skill Invocations a Month"
(https://www.uber.com/nl/en/blog/optimizing-ubers-agent-skills/).
"""

from __future__ import annotations

import re
from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.files import is_binary_bytes, is_resource_path
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument

MAX_TEXT_SCAN_BYTES = 1024 * 1024
_ALLOWED_LOCAL_USERS: frozenset[str] = frozenset(
    {
        "user",
        "username",
        "your-user",
        "your_user",
        "your-name",
        "yourname",
        "example",
        "runner",
        "ci",
        "vscode",
        "ubuntu",
    }
)
_LOCAL_PATH_RE = re.compile(
    r"""(?:^|[\s"'`(=:])((?:/Users/|/home/|[A-Za-z]:\\Users\\|[A-Za-z]:/Users/)([A-Za-z0-9._-]+)(?:[\\/\s"'`):]|$))"""
)

RULE = RuleMeta(
    "no-local-paths",
    Severity.WARN,
    "Clean-room: SKILL.md and text resources avoid author-machine local home paths.",
)


def check(skill: SkillDocument, _config: CheckConfig, _skill_rel: str) -> Iterator[Diagnostic]:
    """Scan SKILL.md and text resources under references/, scripts/, assets/ for local home paths."""
    candidates = sorted(f for f in skill.files if f == "SKILL.md" or is_resource_path(f))
    for rel_file in candidates:
        full_path = skill.root / rel_file
        try:
            raw_bytes = full_path.read_bytes()
        except OSError:
            continue
        if len(raw_bytes) > MAX_TEXT_SCAN_BYTES or is_binary_bytes(raw_bytes):
            continue
        try:
            text = raw_bytes.decode("utf-8")
        except UnicodeDecodeError:
            continue

        file_ref = f"{skill.folder}/{rel_file}"
        for line_no, line in enumerate(text.splitlines(), start=1):
            path_match = _LOCAL_PATH_RE.search(line)
            if path_match and path_match.group(2).lower() not in _ALLOWED_LOCAL_USERS:
                yield Diagnostic(
                    rule=RULE.id,
                    severity=RULE.default_severity,
                    message=(
                        f"machine-specific local path detected in {rel_file}:{line_no} "
                        "(use relative paths or environment variables)"
                    ),
                    skill=skill.folder,
                    file=file_ref,
                    line=line_no,
                )
