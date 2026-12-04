"""LLM-judged semantic quality rules (batched into one cached-prefix call per skill)."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from importlib import resources
from pathlib import Path
import re
from typing import Any, Sequence

import yaml

from skill_linter.config import CheckConfig
from skill_linter.llm.cache import LlmResultCache, build_cache_key
from skill_linter.llm.port import SkillJudge
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.llm import LlmEvaluation, LlmVerdict
from skill_linter.models.rule import RuleMeta
from skill_linter.models.severity import Severity
from skill_linter.models.skill import SkillDocument

_FRONTMATTER_RE = re.compile(r"\A---[ \t]*\n(.*?)\n---[ \t]*(?:\n|\Z)", re.DOTALL)
_ALLOWED_FRONTMATTER_KEYS = frozenset({"id", "default_severity", "description", "max_severity"})


@dataclass(frozen=True)
class LlmRuleDefinition:
    """Declarative LLM rule parsed from a Markdown file with YAML frontmatter."""

    meta: RuleMeta
    instructions: str


def _parse_severity(raw: Any, *, field: str, source: str) -> Severity:
    if not isinstance(raw, str):
        raise ValueError(f"{source}: '{field}' must be a severity string, got {type(raw).__name__}")
    try:
        return Severity(raw.strip().lower())
    except ValueError as exc:
        valid = ", ".join(s.value for s in Severity)
        raise ValueError(f"{source}: invalid '{field}' {raw!r} (expected one of: {valid})") from exc


def parse_llm_rule_markdown(text: str, *, source: str = "<memory>") -> LlmRuleDefinition:
    """Parse a single declarative LLM rule Markdown file (YAML frontmatter + rubric body)."""
    lf_text = text.replace("\r\n", "\n").replace("\r", "\n")
    match = _FRONTMATTER_RE.match(lf_text)
    if not match:
        raise ValueError(f"{source}: missing YAML frontmatter delimited by '---'")

    try:
        loaded = yaml.safe_load(match.group(1))
    except yaml.YAMLError as exc:
        first_line = str(exc).splitlines()[0]
        raise ValueError(f"{source}: invalid YAML frontmatter: {first_line}") from exc

    if not isinstance(loaded, dict):
        raise ValueError(f"{source}: frontmatter must be a YAML mapping")

    unknown_keys = sorted(set(loaded) - _ALLOWED_FRONTMATTER_KEYS)
    if unknown_keys:
        raise ValueError(f"{source}: unknown frontmatter keys: {', '.join(unknown_keys)}")

    rule_id = loaded.get("id")
    if not isinstance(rule_id, str) or not rule_id.strip():
        raise ValueError(f"{source}: 'id' must be a non-empty string")
    rule_id = rule_id.strip()
    if not rule_id.startswith("llm-"):
        raise ValueError(f"{source}: LLM rule id {rule_id!r} must start with 'llm-'")

    description = loaded.get("description")
    if not isinstance(description, str) or not description.strip():
        raise ValueError(f"{source}: 'description' must be a non-empty string")
    description = description.strip()

    if "default_severity" not in loaded:
        raise ValueError(f"{source}: missing required field 'default_severity'")
    default_severity = _parse_severity(loaded["default_severity"], field="default_severity", source=source)

    max_severity_raw = loaded.get("max_severity")
    max_severity = (
        None
        if max_severity_raw is None
        else _parse_severity(max_severity_raw, field="max_severity", source=source)
    )

    instructions = lf_text[match.end() :].strip()
    if not instructions:
        raise ValueError(f"{source}: rule instructions body must be non-empty")

    return LlmRuleDefinition(
        meta=RuleMeta(
            id=rule_id,
            default_severity=default_severity,
            description=description,
            max_severity=max_severity,
        ),
        instructions=instructions,
    )


def load_llm_rule_definitions(rules_dir: Path | None = None) -> dict[str, LlmRuleDefinition]:
    """Discover and parse all declarative `*.md` LLM rule files from a directory."""
    entries = (
        sorted(p for p in rules_dir.iterdir() if p.is_file() and p.suffix == ".md")
        if rules_dir is not None
        else sorted(
            (
                p
                for p in resources.files(__package__).joinpath("llm").iterdir()
                if p.is_file() and p.name.endswith(".md")
            ),
            key=lambda p: p.name,
        )
    )

    definitions: dict[str, LlmRuleDefinition] = {}
    for entry in entries:
        filename = entry.name
        rule = parse_llm_rule_markdown(entry.read_text(encoding="utf-8"), source=filename)
        expected_filename = f"{rule.meta.id}.md"
        if filename != expected_filename:
            raise ValueError(
                f"{filename}: rule id {rule.meta.id!r} must match filename '{expected_filename}'"
            )
        if rule.meta.id in definitions:
            raise ValueError(f"{filename}: duplicate LLM rule id {rule.meta.id!r}")
        definitions[rule.meta.id] = rule
    return definitions


LLM_RULE_DEFINITIONS: dict[str, LlmRuleDefinition] = load_llm_rule_definitions()
LLM_RULE_META: dict[str, RuleMeta] = {
    rule_id: definition.meta for rule_id, definition in LLM_RULE_DEFINITIONS.items()
}


def build_system_prompt(active_rule_ids: Sequence[str]) -> str:
    """Build a deterministic, byte-identical static rubric prefix for KV prompt caching."""
    ordered = sorted(r for r in active_rule_ids if r in LLM_RULE_DEFINITIONS)
    lines = [
        "You are a pragmatic, evidence-first code reviewer evaluating an Agent Skill (SKILL.md + bundled file list).",
        "Evaluate ONLY the active rules listed below. Emit exactly one finding per active rule_id.",
        "",
        "Calibration:",
        "- Default to 'pass' when the skill satisfies the core intent of a rule. Do NOT hunt for theoretical edge cases "
        "or invent hardening suggestions just to emit a warning.",
        "- Flag only material gaps that are likely to cause an agent to fail, guess, or misbehave in normal use.",
        "",
        "Verdict rules:",
        "- 'pass': rule applies and the skill satisfies its core intent.",
        "- 'warn': material gap that is worth improving, though not a hard violation.",
        "- 'fail': clear, concrete violation likely to cause failure in practice.",
        "- 'not_applicable': rule does not apply to this kind of skill (do not penalize non-procedural skills for workflow rules).",
        "",
        "Be concise, cite specific lines or sections from SKILL.md (or bundled files), and never invent problems not evidenced in the text.",
        "When bundled scripts, references, or assets are listed and relevant to a rule (e.g. verifying portability, "
        "error recovery, or deterministic separation), use the `read_skill_file` tool to inspect them instead of guessing.",
        "",
        "Active rules:",
    ]
    for rule_id in ordered:
        lines.append(f"### {rule_id}")
        lines.append(LLM_RULE_DEFINITIONS[rule_id].instructions)
        lines.append("")
    return "\n".join(lines)


def build_user_prompt(skill: SkillDocument) -> str:
    """Format the per-skill dynamic payload placed AFTER the cached static rubric prefix."""
    bundled = sorted(f for f in skill.files if f != "SKILL.md")
    files_block = "\n".join(f"- {f}" for f in bundled) if bundled else "(none — SKILL.md only)"
    numbered = "\n".join(f"{idx}: {line}" for idx, line in enumerate(skill.raw.splitlines(), start=1))
    return (
        f"Skill folder: {skill.folder}\n"
        f"Bundled files:\n{files_block}\n\n"
        f"SKILL.md (with 1-based line numbers):\n{numbered}"
    )


def evaluation_to_diagnostics(
    evaluation: LlmEvaluation,
    *,
    skill_folder: str,
    skill_rel: str,
    active_rule_ids: set[str],
) -> list[Diagnostic]:
    """Convert structured LLM findings into standard Diagnostics (dropping pass/not_applicable)."""
    diags: list[Diagnostic] = []
    for finding in evaluation.findings:
        if finding.rule_id not in active_rule_ids:
            continue
        if finding.verdict in (LlmVerdict.PASS, LlmVerdict.NOT_APPLICABLE):
            continue
        meta = LLM_RULE_META[finding.rule_id]
        severity = Severity.ERROR if finding.verdict is LlmVerdict.FAIL else Severity.WARN
        if meta.max_severity is Severity.WARN and severity is Severity.ERROR:
            severity = Severity.WARN
        msg = finding.reason
        if finding.suggestion:
            msg = f"{msg} — suggestion: {finding.suggestion}"
        diags.append(
            Diagnostic(
                rule=finding.rule_id,
                severity=severity,
                message=msg,
                skill=skill_folder,
                file=skill_rel,
                line=finding.line,
            )
        )
    return diags


def active_llm_rules(config: CheckConfig) -> list[str]:
    """Return sorted LLM rule IDs that are not turned off in config."""
    return sorted(
        rule_id
        for rule_id, meta in LLM_RULE_META.items()
        if config.effective_severity(rule_id, meta.default_severity) is not Severity.OFF
    )


async def evaluate_skills_llm(
    skills: Sequence[SkillDocument],
    config: CheckConfig,
    judge: SkillJudge,
    *,
    cache_dir: Path | None = None,
) -> list[Diagnostic]:
    """Evaluate all valid skills concurrently (bounded by max_concurrency) with a shared cached prefix."""
    rule_ids = active_llm_rules(config)
    valid_skills = [s for s in skills if s.is_valid_yaml]
    if not rule_ids or not valid_skills:
        return []

    system_prompt = build_system_prompt(rule_ids)
    active_set = set(rule_ids)
    semaphore = asyncio.Semaphore(config.llm.max_concurrency)
    cache = LlmResultCache(cache_dir) if cache_dir is not None else None

    async def _eval_one(skill: SkillDocument) -> list[Diagnostic]:
        cache_key: str | None = None
        if cache is not None:
            cache_key = build_cache_key(
                skill,
                system_prompt=system_prompt,
                model=config.llm.model,
                reasoning_effort=config.llm.reasoning_effort,
                temperature=config.llm.temperature,
            )
            cached = cache.get(cache_key)
            if cached is not None:
                return evaluation_to_diagnostics(
                    cached,
                    skill_folder=skill.folder,
                    skill_rel=f"{skill.folder}/SKILL.md",
                    active_rule_ids=active_set,
                )

        async with semaphore:
            evaluation = await judge.evaluate(
                system_prompt,
                build_user_prompt(skill),
                skill_root=skill.root,
            )
        if cache is not None and cache_key is not None:
            cache.put(cache_key, evaluation)
        return evaluation_to_diagnostics(
            evaluation,
            skill_folder=skill.folder,
            skill_rel=f"{skill.folder}/SKILL.md",
            active_rule_ids=active_set,
        )

    results = await asyncio.gather(*(_eval_one(s) for s in valid_skills))
    return [diag for batch in results for diag in batch]
