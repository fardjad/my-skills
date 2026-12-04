"""Configuration defaults and optional TOML/JSON loading."""

from __future__ import annotations

from dataclasses import dataclass, field
import json
from pathlib import Path
import tomllib
from typing import Any

from skill_linter.models.llm_config import LlmConfig
from skill_linter.models.severity import Severity


@dataclass(frozen=True)
class CheckConfig:
    max_body_lines: int = 500
    max_description_tokens: int = 100
    rules: dict[str, Severity] = field(default_factory=dict)
    overrides: dict[str, dict[str, Severity]] = field(default_factory=dict)
    llm: LlmConfig = field(default_factory=LlmConfig)

    def effective_severity(
        self,
        rule_id: str,
        default: Severity,
        *,
        skill: str | None = None,
    ) -> Severity:
        if skill is not None:
            skill_rules = self.overrides.get(skill)
            if skill_rules and rule_id in skill_rules:
                return skill_rules[rule_id]
        return self.rules.get(rule_id, default)

    @classmethod
    def from_mapping(cls, data: dict[str, Any]) -> CheckConfig:
        raw_rules = data.get("rules", {})
        parsed_rules = {str(k): Severity(str(v).lower()) for k, v in raw_rules.items()}
        raw_overrides = data.get("overrides", {})
        parsed_overrides: dict[str, dict[str, Severity]] = {}
        if isinstance(raw_overrides, dict):
            for skill_name, skill_rules in raw_overrides.items():
                if isinstance(skill_rules, dict):
                    parsed_overrides[str(skill_name)] = {
                        str(k): Severity(str(v).lower()) for k, v in skill_rules.items()
                    }
        raw_llm = data.get("llm")
        llm_cfg = LlmConfig.from_mapping(raw_llm) if isinstance(raw_llm, dict) else LlmConfig()
        return cls(
            max_body_lines=int(data.get("max_body_lines", cls.max_body_lines)),
            max_description_tokens=int(
                data.get("max_description_tokens", cls.max_description_tokens)
            ),
            rules=parsed_rules,
            overrides=parsed_overrides,
            llm=llm_cfg,
        )

    @classmethod
    def discover(cls, target: Path) -> Path | None:
        """Walk up from `target` to find the nearest `skill-linter.toml` (stopping at repo root)."""
        current = target.resolve()
        if current.is_file():
            current = current.parent
        for directory in (current, *current.parents):
            candidate = directory / "skill-linter.toml"
            if candidate.is_file():
                return candidate
            if (directory / ".git").exists():
                break
        return None

    @classmethod
    def load(cls, path: Path) -> CheckConfig:
        raw = path.read_bytes()
        if path.suffix.lower() == ".json":
            data = json.loads(raw.decode("utf-8"))
        else:
            data = tomllib.loads(raw.decode("utf-8"))
        section = data.get("skill-linter", data) if isinstance(data, dict) else {}
        return cls.from_mapping(section)
