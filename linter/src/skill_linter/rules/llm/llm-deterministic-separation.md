---
id: llm-deterministic-separation
default_severity: warn
description: "LLM: Mechanical/deterministic operations are separated into testable scripts/tools rather than inline prose/shell recipes."
---

Check whether the skill separates reasoning/decision guidance (prose) from repeated, error-prone mechanical operations (such as multi-endpoint URL building, JSON/text parsing, or data transformations).

- If the skill is purely judgment/reasoning with no mechanical operations, return `verdict='not_applicable'`.
- If repeated mechanical operations are embedded as inline prose recipes or copy-pasted shell pipelines instead of delegated to a bundled script or tool, flag `warn` or `fail`.
- `pass` once a bundled helper handles the mechanical work, or when the skill only invokes standard native CLI commands (such as `git`, `just`, or `uv`). Do NOT demand custom wrapper scripts around standard native CLIs or minor secondary validation checks.
