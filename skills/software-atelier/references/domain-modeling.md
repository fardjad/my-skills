# Domain Modeling & Glossaries (Adapted for Atelier)

> Adapted from Matt Pocock's `domain-modeling` skill (MIT License; see `THIRD_PARTY_LICENSES.md`).

Actively build and sharpen the project's domain model during discovery, discussion, and modeling:

1. **Challenge against the glossary**: When a term conflicts with an existing definition, surface the contradiction immediately.
2. **Sharpen fuzzy language**: Replace vague/overloaded terms (e.g. "account") with canonical domain terms (e.g. `Customer` vs `User`).
3. **Stress-test with concrete scenarios**: Invent edge-case scenarios that probe boundaries and invariants.
4. **Cross-reference with code**: Compare stated rules against the repository; surface contradictions.
5. **Update glossary inline via CLI**: Record resolved terms immediately via `atelier upsert-glossary --area <bounded-context> --term <t> --definition <d>`. Support one glossary area per bounded context in monorepos. Keep every definition completely self-contained and free of implementation details — never cite internal page slugs, decision IDs (like `DEC-008`), or filenames.
6. **Living decisions (reversal-cost triage)**: Record decisions via `atelier upsert-decision`, edited in place with stable IDs and `depends-on` edges. Surface `hard` (one-way door) decisions prominently; move fast on `cheap` decisions.
