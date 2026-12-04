"""Command-line entry point for skill-linter."""

from __future__ import annotations

import os
import argparse
from dataclasses import replace
from pathlib import Path
import sys
from typing import Sequence

from skill_linter.config import CheckConfig
from skill_linter.dotenv_loader import load_cli_dotenv
from skill_linter.formatters import (
    format_report_github,
    format_report_json,
    format_report_text,
    format_stats_json,
    format_stats_text,
)
from skill_linter.lint import lint_catalog
from skill_linter.llm import create_embedding_provider, create_judge
from skill_linter.llm.cache import default_cache_dir
from skill_linter.models.severity import Severity
from skill_linter.rules import ALL_RULES, LLM_RULE_META, OVERLAP_RULE_ID, OVERLAP_RULE_META
from skill_linter.stats import analyze_catalog


_TRUTHY_VALUES = {"1", "true", "yes", "on"}


def _llm_enabled_by_env() -> bool:
    raw = os.environ.get("SKILL_LINTER_DISABLE_LLM", "").strip().lower()
    return raw not in _TRUTHY_VALUES


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="skill-linter",
        description="Quality linter and context-budget analyzer for Agent Skills.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    check_p = sub.add_parser("check", help="Lint a skill folder or a catalog of skills.")
    check_p.add_argument("path", type=Path, help="Path to a skill folder or a skills directory.")
    check_p.add_argument(
        "--format",
        choices=("text", "json", "github"),
        default="text",
        help="Output format (default: text).",
    )
    check_p.add_argument(
        "--strict",
        action="store_true",
        help="Exit non-zero on static warnings as well as errors (LLM warnings remain advisory).",
    )
    check_p.add_argument(
        "--config",
        type=Path,
        default=None,
        help="Optional TOML or JSON config file overriding thresholds, rule severities, or LLM settings.",
    )
    check_p.add_argument(
        "--llm",
        action=argparse.BooleanOptionalAction,
        default=None,
        help="Enable/disable LLM semantic rules (default: enabled unless SKILL_LINTER_DISABLE_LLM is set).",
    )
    check_p.add_argument(
        "--model",
        default=None,
        help="LLM model ID (falls back to LLM_MODEL env var or config default).",
    )
    check_p.add_argument(
        "--embedding-model",
        default=None,
        help="Embedding model ID for activation-overlap recall (falls back to LLM_EMBEDDING_MODEL or config default).",
    )
    check_p.add_argument(
        "--base-url",
        default=None,
        help="Optional custom API base URL (falls back to LLM_BASE_URL env var).",
    )
    check_p.add_argument(
        "--reasoning",
        choices=("none", "minimal", "low", "medium", "high", "xhigh", "max"),
        default=None,
        help="Reasoning effort level (falls back to LLM_REASONING_EFFORT env var; default: low).",
    )
    check_p.add_argument(
        "--no-cache",
        action="store_true",
        help="Bypass the local content-hash cache for LLM verdicts.",
    )
    stats_p = sub.add_parser("stats", help="Measure 3-stage context budgets for skills.")
    stats_p.add_argument("path", type=Path, help="Path to a skill folder or a skills directory.")
    stats_p.add_argument(
        "--format",
        choices=("text", "json"),
        default="text",
        help="Output format (default: text).",
    )

    sub.add_parser("rules", help="List all built-in static and LLM rules and default severities.")
    return parser


def _resolve_llm_config(config: CheckConfig, args: argparse.Namespace) -> CheckConfig:
    updates: dict[str, object] = {}
    model = args.model or os.environ.get("LLM_MODEL", "").strip() or None
    if model is not None:
        updates["model"] = model
    embedding_model = args.embedding_model or os.environ.get("LLM_EMBEDDING_MODEL", "").strip() or None
    if embedding_model is not None:
        updates["embedding_model"] = embedding_model
    base_url = args.base_url or os.environ.get("LLM_BASE_URL", "").strip() or None
    if base_url is not None:
        updates["base_url"] = base_url
    reasoning = args.reasoning or os.environ.get("LLM_REASONING_EFFORT", "").strip().lower() or None
    if reasoning is not None:
        updates["reasoning_effort"] = None if reasoning == "none" else reasoning
    if not updates:
        return config
    return replace(config, llm=replace(config.llm, **updates))

def _cmd_check(args: argparse.Namespace) -> int:
    if not args.path.exists():
        print(f"error: path not found: {args.path}", file=sys.stderr)
        return 2
    load_cli_dotenv(args.path)
    config_path = args.config or CheckConfig.discover(args.path)
    config = CheckConfig.load(config_path) if config_path else CheckConfig()
    config = _resolve_llm_config(config, args)

    llm_enabled = _llm_enabled_by_env() if args.llm is None else args.llm
    judge = None
    embedder = None
    if llm_enabled:
        try:
            judge = create_judge(config.llm)
            overlap_meta = OVERLAP_RULE_META[OVERLAP_RULE_ID]
            overlap_enabled = (
                config.effective_severity(OVERLAP_RULE_ID, overlap_meta.default_severity)
                is not Severity.OFF
            )
            if overlap_enabled and hasattr(judge, "judge_overlap"):
                embedder = create_embedding_provider(config.llm)
        except RuntimeError as exc:
            print(f"error: {exc}", file=sys.stderr)
            return 2
    cache_dir = None if args.no_cache else default_cache_dir(args.path)
    report = lint_catalog(
        args.path,
        config,
        judge=judge,
        embedder=embedder,
        cache_dir=cache_dir,
    )
    if args.format == "json":
        print(format_report_json(report))
    elif args.format == "github":
        output = format_report_github(report)
        if output:
            print(output)
    else:
        print(format_report_text(report))

    return 1 if report.has_failures(strict=args.strict, advisory_warning_rules=frozenset(LLM_RULE_META)) else 0


def _cmd_stats(args: argparse.Namespace) -> int:
    if not args.path.exists():
        print(f"error: path not found: {args.path}", file=sys.stderr)
        return 2
    stats = analyze_catalog(args.path)
    print(format_stats_json(stats) if args.format == "json" else format_stats_text(stats))
    return 0


def _cmd_rules() -> int:
    for rule in sorted(ALL_RULES.values(), key=lambda r: (r.id in LLM_RULE_META, r.id)):
        kind = "llm" if rule.id in LLM_RULE_META else "static"
        print(f"{rule.id:28} {kind:6} {rule.default_severity.value:6} {rule.description}")
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    args = _build_parser().parse_args(argv)
    if args.command == "check":
        return _cmd_check(args)
    if args.command == "stats":
        return _cmd_stats(args)
    if args.command == "rules":
        return _cmd_rules()
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
