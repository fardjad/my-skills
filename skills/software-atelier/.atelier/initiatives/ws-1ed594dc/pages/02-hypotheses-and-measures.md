---
slug: 02-hypotheses-and-measures
type: hypotheses-measures
phase: discover
status: approved
order: 20
title: Chosen Solution, Hypotheses & Measures
summary: The two core solution pillars (playbook-driven initiative workspace and
  receiver-agnostic signal loop), v1 constraints, tech stack, and quantifiable
  measures.
guidance: Carry these measures forward into the Executable Plan so the delivered
  system instruments and proves its hypothesis.
updatedAt: 2026-12-19T20:24:57.597Z
---

## Chosen solution bet

Software Atelier ships as a self-contained Agent Skill built on two core ideas: a playbook-driven initiative workspace and a receiver-agnostic signal loop.

### 1. Playbook-driven initiative workspace

**Hierarchy:** how work is organized inside a repository.

```mermaid
flowchart LR
  WS[Workspace] --> I1[Initiative A]
  WS --> I2[Initiative B]
  I1 --> PH[Phases]
  PH --> DOC[Documents]
  PH --> ART[Artifacts: Decisions, Glossary, Diagrams]
```

**Playbook definition:** what a reusable Playbook brings when you start an Initiative.

```mermaid
flowchart TB
  PB[Playbook] --> PH[Phases & Front Pages]
  PB --> DT[Document Templates]
  PB --> CC[Completion Criteria]
  PB --> PC[Plan Compiler Rules]
```

**Plan compilation:** how approved work turns into a buildable handoff.

```mermaid
flowchart LR
  DOC[Approved Documents] --> PC[Plan Compiler Rules]
  DEC[Living Decisions] --> PC
  GL[Glossary & Diagrams] --> PC
  MS[Quantifiable Measures] --> PC
  PC --> PLAN[Executable Plan]
```

Flat `plan.md` files and long chat threads blur problem discovery, tradeoffs, domain modeling, and implementation tasks together. Teams end up reinventing structure from scratch, sneaking premature solutions into problem framing, and guessing whether a phase is actually ready to move on.

Starting each initiative from a Playbook fixes that. Opinionated defaults work out of the box, while custom playbooks and document templates let teams adapt the workflow when needed. Each Phase Front Page computes completion criteria straight from workspace state, and compiler rules carry every approved decision, glossary term, diagram, and measure into the final Executable Plan.

### 2. Receiver-agnostic signal loop

```mermaid
sequenceDiagram
  participant H as Human (Atelier UI)
  participant Q as Signal Queue (.atelier/.local)
  participant R as Receiver (CLI / MCP / Service)
  participant W as Workspace (via atelier CLI)
  H->>Q: Select text / area / node -> Emit signal (single or batch)
  Note over H: UI enters Waiting state
  R->>Q: Claim signal (status: acknowledged)
  Note over H: UI shows Agent Working + timer
  R->>W: Inspect repo & update docs/decisions/diagrams
  R->>Q: atelier ack <id> --summary "..."
  Q-->>H: SSE refresh + Agent Finished banner
```

Tying a planning UI to one chat window or IDE plugin breaks the moment you switch agents. Plain chat messages also lose spatial context ("which paragraph or diagram node did you mean?") and force noisy turn-by-turn interruptions.

Decoupling the UI behind a signal queue keeps it harness-independent. Today it drives a CLI listener managed by OMP, Claude Code, or Claude Desktop; later it can plug into an MCP server or a shared team service without touching the frontend. Highlighting text anchors feedback on prose, clicking a diagram node anchors feedback on model elements, and drawing a rectangle (`⌘⇧A`) covers cases where text selection does not fit. Because interactive controls and open menus can shift or close while you click, Atelier freezes the UI during area selection so you can capture the exact state on screen. Feedback can be sent one by one or queued into a single batch, and `--self-dev` reuses the same loop to evolve Atelier's own interface.

## Solution direction, constraints, and v1 scope

- Ship as a self-contained skill under `skills/software-atelier/` in `my-skills` with `SKILL.md` run/listen instructions and MIT attribution for adapted third-party guides.
- Keep agents strictly on `atelier` CLI subcommands so persistence adapters stay swappable without changing agent behavior.
- Store workspace data locally in `.atelier/` behind `WorkspaceRepository` (gitignored by default, opt-in to commit). Shareable knowledge (docs, decisions, glossary, diagrams, plan, playbooks, templates) stays cleanly committable while ephemeral runtime queues (`signals.json`, `inbox.json`) live under `.atelier/.local/` (always gitignored).
- Leave cloud backends, multi-user auth, and CI/CD orchestration out of v1. Atelier ends at an Executable Plan and the post-build report loop.

## Tech stack and implementation architecture

- Bun all the way (runtime, bundler, dev server, `bun test`), TypeScript, React, Tailwind CSS v4, Zod, Biome, and dprint.
- Flat, sharp-corner editorial UI (`border-radius: 0`, no drop shadows, 1px hairline borders) with CSS `light-dark()` semantic color tokens and System / Light / Dark themes.
- Strict hexagonal Ports & Adapters (`src/infrastructure -> src/application -> src/model`), with persistence behind `WorkspaceRepository` (filesystem by default, swappable for SQLite, Postgres, or MongoDB later).
- Declarative JSON-to-SVG diagrams (stable `data-id`s for node/edge/region commenting and zoom/pan), inline Mermaid fences, and `[[diagram:<id>]]` embeds.

## Quantifiable measures

| Measure | Baseline failure (chat + `plan.md`) | How Atelier fixes it | Proxy / target |
| --- | --- | --- | --- |
| 1. Hidden-assumption rework | Mid-build surprises and silent downstream drift | Grilling + Living Decisions with `depends-on` staleness | **0** stale or unapproved one-way doors at Plan handoff |
| 2. Human review leverage | Reviewing late PR diffs instead of design and invariants | Structured phase artifacts + anchored inline commenting | **>= 70%** of human comments on Discuss, Model, and Plan |
| 3. Feedback loop friction | Copy/pasting excerpts into chat with no live status | Anchored signals + live Waiting/Working/Finished loop | **Median < 5s** from `createdAt -> acknowledgedAt` |
| 4. Architectural boundary drift | Layer leaks caught manually (or missed) in PRs | Automated hexagonal fitness checks in `bun test` | **0** `model/` or `application/` import violations |

### 1. Hidden-assumption rework

In linear chat and `plan.md`, hard-to-reverse choices (schemas, storage boundaries, external APIs) get buried across dozens of messages. When an upstream assumption changes, nobody sees which downstream choices just broke, so the team hits the conflict mid-build and rewrites code.

Atelier tracks each hard choice as a Living Decision (`DEC-xxx`) with explicit `dependsOn` links. Editing an upstream decision automatically marks downstream dependents `stale` and blocks phase completion until they are reconciled. We measure this by counting decisions in `.atelier/decisions.json` with `reversalCost === "hard"` and `status` equal to `stale` or `proposed` at Plan handoff. Target: `0` per initiative.

### 2. Human review leverage

Without structured domain and architecture artifacts, reviewers either rubber-stamp a vague `plan.md` or burn hours picking through code diffs after the agent has already committed to the wrong model.

Atelier makes domain models, invariants, glossaries, ports, and tradeoffs interactive documents with text-selection, frozen-area, and node-level commenting, moving human critique upstream where changes are cheap. We measure this as the share of human comments in `.atelier/comments.json` whose `phase` is `discuss`, `model`, or `plan`. Target: `>= 70%` per initiative.

### 3. Feedback loop friction

Reading a document in one window and typing "in section 3, second bullet, change X" into a chat box is slow and breaks focus, especially when you have several notes at once.

Highlighting text, clicking a diagram node, or drawing an area rectangle (`⌘⇧A`, which freezes interactive UI state so menus and popovers stay put while you select) emits a structured single or batched signal with full context. The listener claims it immediately (`acknowledged`) and streams live status and SSE refresh back to the browser. We measure this as the median `acknowledgedAt - createdAt` across completed workspace signals in `.atelier/.local/signals.json`. Target: `< 5s` median pickup latency.

### 4. Architectural boundary drift

Even when a plan calls for hexagonal layering, accidental imports (like `model/` pulling in an infrastructure adapter) creep in and make persistence or transport painful to swap later.

The Executable Plan stays independent of Atelier: it specifies ordinary repo-native architecture and boundary tests (for this repo, import-boundary assertions in `src/atelier.test.ts` run via `bun test`) so the built solution has zero runtime or test dependency on Atelier. We measure this by running those repo-native boundary tests on every change. Target: `0` violations on every run.

## Evidence and instrumentation needed

- Every Phase Front Page computes live completion criteria (`met/total %`) deterministically from workspace state.
- Every comment carries full context (`phase`, `architectureLens`, `selfDev`, `uiFrozen`, `viewport`, `targetExcerpt`) and auto-resolves with a `resolutionNote` when its signal is acknowledged via `atelier ack`.
