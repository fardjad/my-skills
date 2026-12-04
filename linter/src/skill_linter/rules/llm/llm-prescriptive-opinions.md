---
id: llm-prescriptive-opinions
default_severity: warn
max_severity: warn
description: "LLM: Surfaces embedded 'way of working' opinions and stack/layout/tooling assumptions so adopting repos can spot or tailor them."
---

Surface embedded "way of working" opinions (e.g. Git flow, testing style, planning rituals, commit/PR conventions) and assumptions about a consumer repo's stack, directory layout, or tooling.

- Opinions are not automatically bad, so NEVER return `verdict='fail'` for this rule.
- Return `verdict='warn'` whenever a skill encodes prescriptive opinions or consumer-repo assumptions that are implicit, hidden, or hard for adopting repos to spot or tailor (citing the exact lines/sections and suggesting how to make them explicit or configurable).
- Return `verdict='pass'` if opinions/assumptions are already stated explicitly and clearly scoped, or `verdict='not_applicable'` if the skill has none.
