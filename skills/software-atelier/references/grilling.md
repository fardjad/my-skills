# Grilling Protocol (Adapted for Atelier)

> Adapted from Matt Pocock's `grilling` skill (MIT License; see `THIRD_PARTY_LICENSES.md`).

When the user triggers **Grill Phase** (signal action `grill`), interview them relentlessly until you reach a shared understanding.

## Design-Tree Rounds

1. Map open ambiguities as a **design tree**: each decision branches into downstream decisions.
2. Identify the **frontier** — every decision whose prerequisites are already settled.
3. Publish the entire frontier as structured Atelier questions (`atelier upsert-question`), choosing the clearest format (single-choice, multi-choice, diagram-compare, tradeoff, or free-text) with your **recommended option** highlighted and **reversal cost** (`cheap` vs `hard`) tagged.
4. **Never ask the user for facts you can look up** in the repository or via tools/MCPs — investigate facts first, ask only for decisions.
5. When answers arrive, recompute the frontier, update affected decisions/glossary/diagrams, and repeat until the frontier is empty.
