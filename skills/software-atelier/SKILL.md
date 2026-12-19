---
name: software-atelier
description: Interactive HTML workspace (Atelier) and background signaling CLI for human-agent collaboration on discovery, domain modeling, architecture design, executable plans, and post-build reports. Use when planning non-trivial software work, running a grilling/domain-modeling session, or iterating on a build report.
---

# Software Atelier

Atelier is a self-contained Bun + TypeScript application that gives human and agent an interactive HTML workspace with a background signal loop.

## Core Rules

1. **Repo is the source of truth** for code and architecture; Atelier is the planning, review, and reporting surface.
2. **CLI-only workspace access**: Read and update workspace state strictly via `atelier` CLI subcommands (never hand-edit `.atelier/` files) so persistence remains adapter-portable.
3. **Progressive phases**: Start with **Discover** + **Plan**; enable **Discuss & Decide**, **Model & Design**, and **Report & Iterate** as scope grows.
4. **High-leverage review**: Focus human review on domain model & invariants → application use cases & ports → hard-to-reverse decisions.
5. **Visual-first authoring**: Proactively replace prose with visuals whenever explaining a flow, sequence, state machine, hierarchy, system boundary, or multi-option tradeoff, and never restate in paragraphs what the visual already shows:
   - **Markdown tables** for comparisons, metrics, and tradeoff matrices.
   - **Inline ```` ```mermaid ```` fences** inside any document for flows, sequences, lifecycles, and hierarchies.
   - **Interactive SVG diagrams (`atelier upsert-diagram`)** embedded inline via `[[diagram:<id>]]` when nodes, edges, or regions need zoom/pan and pin-level commenting.
6. **Clean human prose (`references/unslop.md`)**: Actively apply `references/unslop.md` to every document, decision, question, and plan you write. No em dashes, no `**Label:**` inline-header bullet slop, sentence-case headings, plain words, and concrete specifics.
7. **Proactive interactive formats**: Always choose the most ergonomic, interactive tool and format available instead of passive prose. For multi-item confirmations, scope picks, or tradeoffs, create an interactive `Question` via `atelier upsert-question --multi-select --options ...` (so the human gets checkboxes in the UI) instead of asking them to type numbers in chat.

## Running Atelier & Listening for Signals

From this skill directory (first time: `bun install`):

```bash
# 1. Start the interactive web app for a target project workspace
bun run src/cli.ts serve --workspace /path/to/repo/.atelier --port 4173

# 2. Listen for human signals in the background (blocks and prints JSON per signal)
bun run src/cli.ts listen --workspace /path/to/repo/.atelier --once
```

When a signal arrives:
1. Inspect the signal JSON (`mode`, `signalTarget`, `items[]`).
2. Perform the requested work (codebase inspection, MCP fetches, grilling, domain modeling, diagram/plan updates).
3. Write updates via CLI subcommands (`upsert-page`, `upsert-decision`, `upsert-glossary`, `upsert-diagram`, `upsert-question`, `save-plan`, `complete-step`, `submit-report`). When handling an `execute-plan` signal, implement each requested pending step, run all plan verification checks, mark each completed step via `bun run src/cli.ts complete-step <step-id> --status done`, and update the build report via `submit-report`.
4. Check cross-phase dependency drift via `bun run src/cli.ts drift`. **NEVER** run a blanket `atelier reconcile` to hide real downstream drift: either actually update the affected downstream docs/plan in phase order, or leave them flagged `stale` so the UI surfaces the stale badge and the user can trigger **Sync with Agent**. Only pass `--id <artifact>` to `atelier reconcile` for specific artifacts you verified need no change.
5. Acknowledge completion so the UI inbox updates:
   ```bash
   bun run src/cli.ts ack <signal-id> --summary "Concise summary of changes" --workspace /path/to/repo/.atelier
   ```

## Self-Dev Mode (Evolving Atelier's Own UI)

```bash
bun run dev:self
bun run src/cli.ts listen --target self-dev --once
```

Click **Inspect UI** in the header, select any UI component, describe the change, and signal. When the agent edits `src/infrastructure/web/client/`, the server automatically rebuilds the bundle via `scripts/build-client.ts` (`bun run build:client`) and live-reloads the browser.

## Bundled References

- `references/grilling.md` — Relentless design-tree interview protocol (adapted from Matt Pocock, MIT).
- `references/domain-modeling.md` — Ubiquitous language, per-area glossaries, and reversal-cost decision triage (adapted from Matt Pocock, MIT).
- `references/architecture-lens.md` — Optional Ports & Adapters review lens and executable fitness functions.
- `references/plan-report-contract.md` — Executable plan schema and mandatory post-build report loop.
- `references/unslop.md` — Embedded prose rules to strip AI writing patterns from all Atelier documents.
