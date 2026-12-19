import type { DocumentStatus, DocumentTemplate } from "../../model/index.ts";

const STANDARD_STATUSES: readonly DocumentStatus[] = [
  "seed",
  "draft",
  "review",
  "approved",
  "stale",
];

/**
 * Default opinionated Hyperagentic + Domain-Driven template set across the 5 Atelier phases.
 */
export const DEFAULT_DOCUMENT_TEMPLATES: readonly DocumentTemplate[] = [
  {
    id: "problem-brief",
    label: "Problem Brief",
    description:
      "Problem-only brief: concrete pain, affected roles/systems, and current baseline reality — no solution choices.",
    defaultPhase: "discover",
    defaultSlug: "01-problem-brief",
    defaultOrder: 10,
    defaultTitle: "Problem Brief & Current Reality",
    defaultSummary:
      "What problem is worth solving, who is affected, and today's observable baseline reality (strictly no solution or architecture decisions).",
    guidance:
      "Strictly problem-only: describe the pain, who is affected, current failure modes, and observable baseline facts. Prefer an inline ```mermaid``` current-state failure flow or table over long prose. Do NOT put tech stack, architecture, packaging, design decisions, or v1 scoping/non-goals here — move anything decision-shaped to Solution Direction, Hypotheses & Measures.",
    initialBody: `## Problem Statement

Describe the concrete pain, failure mode, or opportunity — without prescribing a fix or architecture.

## Who Is Affected & Current Failure Modes

- Who experiences this problem today, and what breaks or slows down as a result?

## Current Reality & Evidence

- Observable baseline behavior, key repo files, incidents, or user evidence (facts only — no proposed decisions).

## Open Questions

- What facts about the problem or current baseline still need verification?`,
    autoScaffold: true,
    blocks: ["guidance-banner", "markdown-sections", "discovery-input", "phase-questions"],
    actions: [
      {
        id: "ground-in-repo",
        label: "Ground in Repo",
        description: "Inspect relevant repo files and attach verified path:line baseline evidence.",
        signalAction: "fetch-source",
        prompt:
          "Inspect the repository to ground this Problem Brief's Current Reality & Evidence section with verified `path:line` citations and concrete baseline facts (no solution choices).",
      },
      {
        id: "grill-problem",
        label: "Grill Problem & Strip Solutions",
        description: "Challenge the framing and flag any disguised solution choices.",
        signalAction: "grill",
        prompt:
          "Grill this Problem Brief: flag and move out any disguised solution, stack, or scoping decisions; verify current baseline reality with evidence; and challenge unstated assumptions.",
      },
    ],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
  {
    id: "hypotheses-measures",
    label: "Solution Direction & Measures",
    description:
      "Chosen solution direction, design constraints, v1 scope/non-goals, and quantifiable post-ship proof metrics.",
    defaultPhase: "discover",
    defaultSlug: "02-hypotheses-and-measures",
    defaultOrder: 20,
    defaultTitle: "Solution Direction, Hypotheses & Measures",
    defaultSummary:
      "Chosen solution bet, design constraints, v1 non-goals, and quantifiable measures that will prove or disprove success.",
    guidance:
      "All solution-side framing lives here (never in Problem Brief): chosen direction, design constraints, explicit v1 non-goals, and quantifiable measures carried forward into the Executable Plan. Use inline ```mermaid``` or `[[diagram:<id>]]` to visualize core pillars/flows instead of walls of text.",
    initialBody: `## Chosen solution bet

Explain each core pillar one by one (what it is, why it exists, how it helps) with focused \`\`\`mermaid\`\`\` diagrams (split into multiple small diagrams rather than one overloaded chart).

## Solution direction, constraints, and scope

- Key delivery constraints and explicit v1 non-goals.

## Tech stack and implementation architecture

- Keep runtime, language, and tooling choices in this dedicated section rather than mixing them into the problem/pillar framing.

## Quantifiable measures

| Measure | Baseline failure | How the solution fixes it | Proxy / target |
| --- | --- | --- | --- |
| Primary outcome | What the user does today and why it fails | Concrete mechanism | Deterministic metric & target |

Explain each measure in a short subsection covering baseline behavior, why it hurts, how the solution fixes it, and the exact proxy metric.`,
    autoScaffold: true,
    blocks: ["guidance-banner", "markdown-sections"],
    actions: [
      {
        id: "sync-measures-to-plan",
        label: "Carry Measures to Plan",
        signalAction: "update-downstream",
        prompt:
          "Propagate these solution constraints, hypotheses, and quantifiable measures into the Executable Plan so instrumentation is built in.",
      },
    ],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
  {
    id: "decision-log",
    label: "Decision Log",
    description: "Triage one-way doors vs. cheap defaults with dependency staleness.",
    defaultPhase: "discuss",
    defaultSlug: "03-decisions-and-tradeoffs",
    defaultOrder: 30,
    defaultTitle: "Tradeoffs & Living Verdicts",
    defaultSummary:
      "One-way vs. cheap-to-reverse choices, edited in place with dependency staleness.",
    guidance:
      "Triage by reversal cost (hyperagentic): move fast on cheap-to-reverse choices; surface hard-to-reverse one-way doors (schemas, external contracts, auth, core invariants) for deliberate human verdict. Use comparison tables for multi-option tradeoffs and ```mermaid``` dependency graphs for coupled decisions.",
    initialBody: `## Hard-to-Reverse Decisions (One-Way Doors)

- Record schemas, external APIs, security boundaries, and core invariants here and in the Living Decisions ledger below.

## Cheap-to-Reverse Defaults

- Choices the agent can propose, record briefly, and revisit later.

## Grilling Notes

- Trigger **Grill Decisions** to expose hidden assumptions and unvisited branches of the design tree.`,
    autoScaffold: true,
    blocks: ["guidance-banner", "markdown-sections", "decisions-ledger", "phase-questions"],
    actions: [
      {
        id: "grill-decisions",
        label: "Grill Tradeoffs",
        signalAction: "grill",
        prompt:
          "Grill open tradeoffs in this Decision Log; classify each as cheap-to-reverse vs hard one-way door and record verdicts.",
      },
      {
        id: "reconcile-stale",
        label: "Reconcile Stale Decisions",
        signalAction: "update-downstream",
        prompt:
          "Review any stale decisions whose upstream dependencies changed and propose updated verdicts.",
      },
    ],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
  {
    id: "c4-architecture",
    label: "C4 Architecture",
    description:
      "Optional C4 architecture section parent: system context (C1), containers (C2), and components (C3) as needed.",
    defaultPhase: "model",
    defaultSlug: "04-c4-architecture",
    defaultOrder: 35,
    defaultTitle: "C4 Architecture",
    defaultSummary:
      "Zoomable system architecture across Context (C1), Containers (C2), and Components (C3) — create child views only for the levels you need.",
    guidance:
      "Keep this page as the C4 index linking to child `c4-view` pages (C1 System Context, C2 Containers, C3 Components if needed). Use visual diagrams (`[[diagram:<id>]]` or inline ```mermaid```) instead of prose.",
    initialBody: `## C4 views

Create only the levels that clarify boundaries for this initiative:

- **C1 — System Context**: actors, external systems, and system boundary.
- **C2 — Containers**: runtime deployables, data stores, and transport protocols.
- **C3 — Components** *(optional)*: internal modules inside complex containers.`,
    autoScaffold: false,
    blocks: ["guidance-banner", "markdown-sections", "diagrams-canvas"],
    actions: [
      {
        id: "draft-c4",
        label: "Draft C1/C2 Views",
        signalAction: "update-downstream",
        prompt:
          "Draft or refresh C1 System Context and C2 Container child pages (`c4-view`) with focused Mermaid or interactive SVG diagrams.",
      },
    ],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
  {
    id: "c4-view",
    label: "C4 View (C1 / C2 / C3)",
    description:
      "Individual C4 level page (System Context, Container, or Component) nested under C4 Architecture.",
    defaultPhase: "model",
    defaultSlug: "04-c4-c1-context",
    defaultOrder: 36,
    defaultParentSlug: "04-c4-architecture",
    defaultTitle: "C1: System Context",
    defaultSummary: "Focused C4 view showing boundaries, actors/containers, and protocols.",
    guidance:
      "Lead with a clean diagram (`[[diagram:<id>]]` or inline ```mermaid```). Follow only with boundary responsibilities and protocol constraints not already visible in the diagram.",
    initialBody: `## Diagram

\`\`\`mermaid
flowchart LR
  U[User] --> S[System]
\`\`\`

## Responsibilities and protocols

| Element | Responsibility | Protocol / boundary |
| --- | --- | --- |
| System | Core scope | Local / HTTP |`,
    autoScaffold: false,
    blocks: ["guidance-banner", "markdown-sections"],
    actions: [],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
  {
    id: "domain-model",
    label: "DDD (Domain Model)",
    description:
      "Domain-Driven Design section parent: bounded contexts, ubiquitous language, aggregate map, and links to per-model child pages.",
    defaultPhase: "model",
    defaultSlug: "04-domain-model-and-invariants",
    defaultOrder: 40,
    defaultTitle: "DDD — Domain Model & Invariants",
    defaultSummary:
      "Entities, aggregates, value objects, state transitions, and rules that must always hold.",
    guidance:
      "Human review has highest leverage here. Keep this page as the domain index: show the aggregate map (`[[diagram:<id>]]` or ```mermaid```), compact TypeScript/pseudocode data shapes, and `[Model Name](page:<slug>)` links to a dedicated `domain-entity` page per core model so each model's schema, invariants, and snippets are easy to review and edit.",
    initialBody: `## Aggregate map

Embed an overview diagram (\`[[diagram:<id>]]\` or \`\`\`mermaid\`\`\`) showing how core models relate.

## Core models

Link each core model to its own \`domain-entity\` page (e.g. \`[Order](page:04a-model-order)\`) with a compact TypeScript/pseudocode type summary here.

## Cross-model invariants

1. State each invariant as a falsifiable rule.
2. Flag intricate state machines or ordering rules for deterministic checks.`,
    autoScaffold: true,
    blocks: [
      "guidance-banner",
      "markdown-sections",
      "diagrams-canvas",
      "glossary-table",
      "phase-questions",
    ],
    actions: [
      {
        id: "grill-domain",
        label: "Challenge Invariants & Edge Cases",
        signalAction: "grill",
        prompt:
          "Stress-test this Domain Model: find missing invariants, ambiguous glossary terms, and illegal state transitions.",
      },
    ],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
  {
    id: "domain-entity",
    label: "Domain Entity / Aggregate",
    description:
      "Dedicated page for a single domain model: purpose, TypeScript/pseudocode schema, invariants, state transitions, and editable snippets.",
    defaultPhase: "model",
    defaultSlug: "04a-model-entity",
    defaultOrder: 45,
    defaultParentSlug: "04-domain-model-and-invariants",
    defaultTitle: "Model: Entity Name",
    defaultSummary: "Schema, invariants, state transitions, and usage snippets for one core domain model.",
    guidance:
      "Keep one page per core domain model so reviewers can read and edit its schema, invariants, and code snippets in isolation. Link back to the main Domain Model index via `[Domain Model](page:04-domain-model-and-invariants)`.",
    initialBody: `## Purpose

Why this model exists and what boundary it owns.

## Schema (TypeScript / pseudocode)

\`\`\`ts
export interface EntityName {
  readonly id: string;
}
\`\`\`

## Invariants

1. State each rule that must always hold for this model.

## State transitions and edge cases

- Allowed transitions and illegal states.

## Snippets

\`\`\`ts
// Concrete example instance or helper function
\`\`\``,
    autoScaffold: false,
    blocks: ["guidance-banner", "markdown-sections"],
    actions: [
      {
        id: "grill-entity",
        label: "Challenge Model & Invariants",
        signalAction: "grill",
        prompt:
          "Stress-test this domain entity's schema, field types, invariants, and illegal state transitions.",
      },
    ],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
  {
    id: "architecture-boundaries",
    label: "Code Layout & Architecture",
    description:
      "Code layout and hexagonal responsibility hierarchy (without implementation code): layer boundaries, models, and responsibility maps.",
    defaultPhase: "model",
    defaultSlug: "05-use-cases-and-boundaries",
    defaultOrder: 50,
    defaultTitle: "Code Layout & Architecture",
    defaultSummary:
      "Hexagonal folder/layer hierarchy, module responsibilities, dependency rules, and repo-native fitness checks (no implementation code).",
    guidance:
      "Show the code layout hierarchy (e.g. model -> application/ports -> infrastructure) and describe each part's responsibility and key data models without dumping implementation code. Link child `layer-responsibility` pages for each layer.",
    initialBody: `## Layer hierarchy and dependency direction

\`\`\`mermaid
flowchart LR
  INFRA[infrastructure/] -->|implements ports & calls| APP[application/]
  APP -->|orchestrates| MODEL[model/]
\`\`\`

## Responsibility map

| Folder / layer | Owns | Must never depend on | Detail page |
| --- | --- | --- | --- |
| \`model/\` | Entities, value objects, pure invariants | \`application/\`, \`infrastructure/\` | — |
| \`application/\` | Use cases and port interfaces | \`infrastructure/\` | — |
| \`infrastructure/\` | Concrete persistence, web, CLI adapters | — | — |

## Executable fitness rules

- Repo-native import-boundary tests enforce inward-only dependencies on every test run.`,
    autoScaffold: true,
    blocks: ["guidance-banner", "markdown-sections", "diagrams-canvas"],
    actions: [
      {
        id: "verify-boundaries",
        label: "Draft Fitness Functions",
        signalAction: "update-downstream",
        prompt:
          "Turn the architectural boundaries in this document into concrete repo-native executable fitness checks in the Executable Plan.",
      },
    ],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
  {
    id: "ports-and-adapters",
    label: "Ports & Adapters (Hexagonal)",
    description:
      "Optional hexagonal architecture template defining inward-only layers (infrastructure -> application/ports -> model) and repo-native boundary fitness rules.",
    defaultPhase: "model",
    defaultSlug: "05-ports-and-adapters",
    defaultOrder: 50,
    defaultTitle: "Ports & Adapters (Hexagonal Architecture)",
    defaultSummary:
      "Hexagonal layer hierarchy (infrastructure -> application/ports -> model), outbound port contracts, and repo-native boundary fitness checks.",
    guidance:
      "Add this template when an initiative uses Ports & Adapters (Hexagonal) architecture. Keep `model/` pure (zero framework/I/O imports), keep `application/` focused on use cases and `ports/` contracts, put concrete adapters in `infrastructure/`, and encode inward-only dependency rules as repo-native fitness tests.",
    initialBody: `## Layering and dependency direction

\`\`\`mermaid
flowchart LR
  INFRA[infrastructure/] -->|implements ports & calls| APP[application/]
  APP -->|orchestrates| MODEL[model/]
  CFG[config/] -.->|edge validation| INFRA
\`\`\`

Dependencies point strictly inward: \`infrastructure -> application -> model\`, with \`config\` isolated at the edge.

## Layer responsibilities

| Layer | Owns | Must never import |
| --- | --- | --- |
| \`model/\` | Entities, aggregates, value objects, pure invariants | \`application/\`, \`infrastructure/\`, HTTP/DB/UI frameworks |
| \`application/\` | Use cases, orchestration, outbound \`ports/\` interfaces | \`infrastructure/\` |
| \`infrastructure/\` | Concrete persistence, web, CLI, and external API adapters | — |

## Outbound ports

- List each outbound port contract (persistence, messaging, clock, external clients) and its swappable adapter(s).

## Repo-native fitness checks

- \`model/\` never imports \`application/\` or \`infrastructure/\`.
- \`application/\` never imports \`infrastructure/\`.
- Critical domain invariants live in one canonical place in \`model/\`.`,
    autoScaffold: false,
    blocks: ["guidance-banner", "markdown-sections", "diagrams-canvas"],
    actions: [
      {
        id: "draft-hexagonal-fitness",
        label: "Draft Boundary Fitness Tests",
        signalAction: "update-downstream",
        prompt:
          "Turn these Ports & Adapters layering rules into concrete repo-native import-boundary fitness checks in the Executable Plan.",
      },
    ],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
  {
    id: "layer-responsibility",
    label: "Architecture Layer / Module",
    description:
      "Child page under Code Layout & Architecture describing one layer's folder structure, models/ports, and responsibilities (without code).",
    defaultPhase: "model",
    defaultSlug: "05a-layer-model",
    defaultOrder: 51,
    defaultParentSlug: "05-use-cases-and-boundaries",
    defaultTitle: "Layer: Module Name",
    defaultSummary: "Folder structure, owned responsibilities, and model/port boundaries (no implementation code).",
    guidance:
      "Do NOT paste implementation code here. Show only the folder/module hierarchy, what each part is responsible for, and the domain models or port contracts it owns.",
    initialBody: `## Structure

\`\`\`text
layer/
  module-a  — responsibility
\`\`\`

## Responsibilities

- What this layer owns and what it explicitly refuses to own.

## Models / contracts owned

- Type/interface signatures or links to \`domain-entity\` pages.`,
    autoScaffold: false,
    blocks: ["guidance-banner", "markdown-sections"],
    actions: [],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
  {
    id: "adr-index",
    label: "Decisions & ADRs (Model)",
    description:
      "Optional section parent under Model & Design collecting Architecture Decision Records (ADRs) for hard-to-reverse design choices.",
    defaultPhase: "model",
    defaultSlug: "05d-decisions-and-adrs",
    defaultOrder: 55,
    defaultTitle: "Decisions & ADRs",
    defaultSummary:
      "Index of architectural decision records (ADRs) capturing hard-to-reverse design choices, tradeoffs, and consequences.",
    guidance:
      "Keep this page as the ADR index linking to child `adr-record` pages and the Living Decisions ledger. Add an ADR child page only when a choice is hard to reverse and involves real tradeoffs.",
    initialBody: `## Architecture decisions

Link each ADR child page (\`[ADR-001: Title](page:05d-adr-001)\`) below with status and reversal cost.

| ID | Decision | Verdict | Reversal cost |
| --- | --- | --- | --- |
| ADR-001 | — | — | Hard |`,
    autoScaffold: false,
    blocks: ["guidance-banner", "markdown-sections", "decisions-ledger"],
    actions: [
      {
        id: "grill-adrs",
        label: "Challenge ADRs",
        signalAction: "grill",
        prompt:
          "Review architectural decisions and flag missing ADRs for hard-to-reverse boundaries or stale downstream consequences.",
      },
    ],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
  {
    id: "adr-record",
    label: "Architecture Decision (ADR)",
    description:
      "Optional ADR / Design Decision page under Model & Design for a hard-to-reverse architectural choice.",
    defaultPhase: "model",
    defaultSlug: "05d-adr-record",
    defaultOrder: 56,
    defaultParentSlug: "05d-decisions-and-adrs",
    defaultTitle: "ADR: Decision Title",
    defaultSummary: "Context, options compared, chosen verdict, and consequences for an architectural decision.",
    guidance:
      "Create an ADR page only when a decision is hard to reverse, surprising without context, and a genuine tradeoff between viable options.",
    initialBody: `## Context

What forced this decision.

## Options compared

| Option | Upside | Downside | Reversal cost |
| --- | --- | --- | --- |
| Option A | — | — | Hard |

## Decision and consequences

- Chosen option, why, and what downstream choices depend on it.`,
    autoScaffold: false,
    blocks: ["guidance-banner", "markdown-sections"],
    actions: [],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
  {
    id: "executable-plan",
    label: "Executable Plan",
    description: "Self-contained build spec: intent, constraints, invariants, and deterministic checks.",
    defaultPhase: "plan",
    defaultSlug: "06-executable-plan",
    defaultOrder: 60,
    defaultTitle: "Executable Plan (Constraints & Checks)",
    defaultSummary:
      "Self-contained build specification: intent, invariants, constraints, and deterministic checks.",
    guidance:
      "Constraints before instructions; checks before inspection. Use a ```mermaid``` slice/dependency flow and a compact check table to give the implementing agent exact invariants, boundaries, hypothesis measures, and non-vacuous verification commands.",
    initialBody: `## Intent & Scope

State the exact outcome and why it matters.

## Explicit Constraints & Non-Goals

- What the implementing agent must preserve or avoid.

## Implementation Slices

1. Slice 1 — domain model & invariants
2. Slice 2 — application use cases & ports
3. Slice 3 — infrastructure adapters & wiring

## Deterministic Verification Checks

- Unit / invariant tests:
- Architectural fitness functions:
- Acceptance & hypothesis instrumentation checks:

## Mandatory Post-Build Report

After all verification checks pass, submit the build report via \`atelier submit-report\`.`,
    autoScaffold: true,
    blocks: ["guidance-banner", "markdown-sections", "executable-plan-spec", "phase-questions"],
    actions: [
      {
        id: "synthesize-plan",
        label: "Synthesize Plan from Upstream Docs",
        signalAction: "update-downstream",
        prompt:
          "Synthesize and update the structured Executable Plan (intent, invariants, steps, deterministic checks, hypothesis measures) from all upstream Discover, Discuss, and Model documents.",
        style: "primary",
      },
    ],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
  {
    id: "build-report",
    label: "Build Report & Machinery",
    description: "Post-build results, deviations, blockers, and permanent machinery upgrades.",
    defaultPhase: "report",
    defaultSlug: "07-build-report-and-machinery",
    defaultOrder: 70,
    defaultTitle: "Build Report & Machinery Improvements",
    defaultSummary:
      "What shipped, check results, deviations, blockers, and permanent rule/check upgrades.",
    guidance:
      "When something fails or drifts, prefer fixing the machinery (add a permanent constraint, glossary rule, or fitness function) rather than only patching the output.",
    initialBody: `## Build Summary

- Mapped against the executable plan and hypothesis measures.

## Verification Results

- Record pass/fail status of every check.

## Deviations, Blockers & Remaining Work

- Anything unfinished or changed from the plan.

## Machinery Improvements

- Permanent constraints, glossary clarifications, or fitness functions to encode so this class of issue cannot recur.`,
    autoScaffold: true,
    blocks: ["guidance-banner", "build-report-summary", "markdown-sections", "phase-questions"],
    actions: [
      {
        id: "fix-machinery",
        label: "Fix the Machinery",
        signalAction: "fix-machinery",
        prompt:
          "Encode recurring build-report issues into permanent constraints, glossary rules, or architectural fitness functions.",
        style: "primary",
      },
    ],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
  {
    id: "hypothesis-dashboard",
    label: "Hypothesis Dashboard",
    description:
      "Dedicated per-initiative dashboard tracking whether the initiative's hypotheses held, with explicit data sources and agent extraction tools.",
    defaultPhase: "report",
    defaultSlug: "07b-hypothesis-dashboard",
    defaultOrder: 75,
    defaultTitle: "Hypothesis Dashboard & Data Sources",
    defaultSummary:
      "Live proof scorecard for this initiative's hypotheses, specifying the exact data sources and tools the agent must use to extract and verify each measure.",
    guidance:
      "Every hypothesis measure must name its concrete Data Source (e.g., Datadog, SQL/Athena, CI/test suite, production logs, or workspace JSON) and the exact Extraction Tool/Command the agent should run. Never guess outcomes — click Verify Hypotheses with Agent so the agent queries each source and updates the report.",
    initialBody: `## Data Sources & Agent Extraction Plan

Specify where each hypothesis measure lives and the exact tool/query the agent must use to extract real values.

| Measure | Data Source | Extraction Tool / Command | Target |
| --- | --- | --- | --- |
| Primary outcome | e.g., Datadog / Repo tests / Analytics | e.g., \`mcp datadog\` / \`bun test\` | Concrete threshold |

## Interpretation & Next Steps

- Summarize what the extracted data proved, what disproved an assumption, and what follow-up action is needed.`,
    autoScaffold: true,
    blocks: ["guidance-banner", "hypothesis-dashboard", "markdown-sections"],
    actions: [
      {
        id: "extract-and-verify-hypotheses",
        label: "Extract Data & Verify Hypotheses",
        signalAction: "fetch-source",
        prompt:
          "For every hypothesis measure on this initiative, use its specified data source and extraction tool/command (CLI, MCP, tests, or workspace state) to fetch real observed values, then update the report via `atelier save-impact-report` and summarize findings on this page.",
        style: "primary",
      },
    ],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
  {
    id: "note",
    label: "Freeform Note",
    description: "General collaborative Markdown document for working notes, spikes, or references.",
    defaultPhase: "discover",
    defaultSlug: "note",
    defaultOrder: 100,
    defaultTitle: "Working Note",
    defaultSummary: "Collaborative working note.",
    guidance: "",
    initialBody: `## Overview

Capture context, notes, or spike findings here.`,
    autoScaffold: false,
    blocks: ["markdown-sections"],
    actions: [],
    capabilities: {
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: STANDARD_STATUSES,
    },
    source: "builtin",
  },
];

export const HYPERAGENTIC_DOCUMENT_TEMPLATES: readonly DocumentTemplate[] = DEFAULT_DOCUMENT_TEMPLATES;
