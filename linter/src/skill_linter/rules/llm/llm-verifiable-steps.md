---
id: llm-verifiable-steps
default_severity: warn
description: "LLM: Procedural workflows break work into clear, ordered steps with observable verification."
# Inspired by Uber Engineering, "How Uber Evals 1 Million Agent Skill Invocations a Month" (https://www.uber.com/nl/en/blog/optimizing-ubers-agent-skills/)
---

Check whether the skill describes a multi-step procedural workflow.

- If it is a non-procedural guideline or principles catalog, return `verdict='not_applicable'`.
- If it IS procedural, check that steps are clearly ordered and that key gates (such as pre-flight checks, post-action confirmation, or final output verification) specify observable verification.
- `pass` when the workflow is clearly ordered and key gates are verifiable. Do NOT require an explicit checkpoint on every intermediate step or nitpick minor wording when verification intent is already clear.
