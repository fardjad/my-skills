---
slug: 05a-layer-model
type: layer-responsibility
phase: model
status: approved
order: 51
parentSlug: 05-use-cases-and-boundaries
title: "Layer: Domain Model (src/model/)"
summary: Pure domain types, playbooks, templates, and invariant functions with
  zero framework dependencies.
updatedAt: 2026-12-19T21:39:04.607Z
---

Back to [Code Layout & Architecture](page:05-use-cases-and-boundaries).

## Folder hierarchy

```text
src/model/
  workspace.ts   — WorkspaceConfig, InitiativeSummary, PageDocument, DiscoverySource, Comment, GlossaryTerm, Question, Plan, Report
  decisions.ts   — Decision, ReversalCost, DecisionStatus, transitive staleness propagation rule
  diagrams.ts    — Diagram, DeclarativeSvgSpec (nodes, edges, regions) and Mermaid diagram contracts
  signals.ts     — Signal, SignalItem, SignalTarget ("workspace" | "self-dev"), 3-state lifecycle
  templates.ts   — DocumentTemplate registry, built-in templates, merge/resolve helpers
  playbook.ts    — Playbook, PlaybookPhase, PhaseCompletionCriterion, deterministic phase evaluator
```

## Responsibilities

- Owns the canonical ubiquitous language and every pure domain invariant.
- Computes transitive decision staleness and deterministic phase completion without touching disk or network.
- Refuses all I/O, HTTP, React, Zod, or filesystem imports.

## Related model pages

- [Model: Playbook](page:04a-model-playbook)
- [Model: Initiative](page:04b-model-initiative)
- [Model: DocumentTemplate & PageDocument](page:04c-model-document-template)
- [Model: Decision (Living Verdict)](page:04d-model-decision)
- [Model: Comment & Signal](page:04e-model-signal-comment)

## Core vs. Built-in Playbook Split (DEC-012)

- `src/model/` stays strictly methodology-agnostic: universal entities (`Initiative`, `PageDocument`, `Comment`, `Signal`, `Diagram`, `Decision`, `ExecutablePlan`, `BuildReport`), the deterministic drift engine, Atelier Impact telemetry, and generic `Playbook` / `DocumentTemplate` types.
- Concrete built-in Playbook data (phase definitions, phase-flow dependency rules, and the 16 Hyperagentic templates) belongs in `src/playbooks/hyperagentic/` rather than hardcoded inside `src/model/`.
