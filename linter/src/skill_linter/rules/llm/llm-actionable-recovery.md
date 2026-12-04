---
id: llm-actionable-recovery
default_severity: warn
description: "LLM: Skills interacting with external tools/APIs document concrete failure modes and fixes (no vague 'try again')."
# Inspired by Uber Engineering, "How Uber Evals 1 Million Agent Skill Invocations a Month" (https://www.uber.com/nl/en/blog/optimizing-ubers-agent-skills/)
---

Check whether the skill invokes external tools, services, CLIs, or network endpoints.

- If it does NOT (e.g. a pure coding convention or prose/testing guideline), return `verdict='not_applicable'`.
- If it DOES, verify that the primary failure modes (such as unreachable network, service errors, missing targets, or invalid input/output) have concrete, actionable recovery steps rather than vague advice like "try again", "retry", or "fix the error".
- `pass` once primary failure modes are concretely covered. Do NOT flag missing recovery for minor secondary or OS-level edge cases (such as filesystem permissions, argparse usage errors, or rare race conditions) when the main recovery paths are already concrete and clear.
