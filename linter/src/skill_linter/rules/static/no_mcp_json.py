"""Rule: no-mcp-json — skills must not bundle .mcp.json.

Inspired by Uber Engineering, "How Uber Evals 1 Million Agent Skill Invocations a Month"
(https://www.uber.com/nl/en/blog/optimizing-ubers-agent-skills/) and Cloudflare's Code Mode
(https://blog.cloudflare.com/code-mode/).
"""

from __future__ import annotations

import posixpath
from typing import Iterator

from skill_linter.config import CheckConfig
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument

RULE = RuleMeta(
    "no-mcp-json",
    Severity.ERROR,
    "Skills must not bundle .mcp.json (preloading MCP tool schemas bloats context; prefer scripts).",
)


def check(skill: SkillDocument, _config: CheckConfig, _skill_rel: str) -> Iterator[Diagnostic]:
    if not skill.is_valid_yaml:
        return
    for rel_file in sorted(skill.files):
        if posixpath.basename(rel_file) == ".mcp.json":
            yield Diagnostic(
                rule=RULE.id,
                severity=RULE.default_severity,
                message=f"bundled '{rel_file}' preloads MCP tool schemas into context; prefer a script",
                skill=skill.folder,
                file=f"{skill.folder}/{rel_file}",
            )
