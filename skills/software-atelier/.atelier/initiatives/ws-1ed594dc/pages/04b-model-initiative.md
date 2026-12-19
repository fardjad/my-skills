---
slug: 04b-model-initiative
type: domain-entity
phase: model
status: approved
order: 42
parentSlug: 04-domain-model-and-invariants
title: "Model: Initiative"
summary: Isolated planning and delivery effort instantiated from a Playbook
  inside a Workspace.
updatedAt: 2026-12-19T22:47:34.189Z
---

Back to [Domain Model index](page:04-domain-model-and-invariants).

## Purpose

An Initiative represents one concrete product or engineering effort inside a repository's `.atelier/` workspace. A single workspace can hold multiple Initiatives side by side without mixing their documents, decisions, glossaries, or plans.

Architectural styles (such as Ports & Adapters / Hexagonal) are deliberately kept out of the core Initiative model and added as optional Document Templates under Model & Design instead.

## Schema

```ts
export type PhaseId = "discover" | "discuss" | "model" | "plan" | "report";

export interface WorkspaceConfig {
  readonly id: string;
  readonly title: string;
  readonly goal: string;
  readonly playbookId: string;
  readonly enabledPhases: readonly PhaseId[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface InitiativeSummary {
  readonly id: string;
  readonly title: string;
  readonly goal: string;
  readonly playbookId: string;
  readonly updatedAt: string;
}
```

## Invariants

1. Minimal phase floor: `discover` and `plan` are always enabled (`normalizeEnabledPhases` enforces this on every config write).
2. Isolation: mutating pages, sources, decisions, diagrams, or comments in one Initiative never touches another Initiative.
3. Non-empty workspace: deleting the last remaining Initiative is rejected so the workspace always has an active Initiative.

## Snippet

```ts
// Create and switch to a new initiative from a playbook
await service.createInitiative({
  title: "Payments v2 Migration",
  goal: "Move checkout ledger to idempotent event writes",
  playbookId: "hyperagentic-ddd",
});
```

## Executable Plan Todos & Hypothesis Data Sources

```ts
export type PlanStepStatus = "pending" | "in-progress" | "done" | "blocked";

export interface PlanStep {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status?: PlanStepStatus;
  readonly completedAt?: string;
  readonly note?: string;
}

export interface HypothesisMeasure {
  readonly id: string;
  readonly metric: string;
  readonly target: string;
  readonly timeframe: string;
  readonly dataSource?: string;
  readonly extractionTool?: string;
}
```

- **Diff-aware re-save invariant**: Saving a revised `ExecutablePlan` preserves `done` on unchanged steps while automatically resetting new or edited steps to `pending`.
- **Spec-hash invariant**: `dependencies.ts` hashes only `{ id, title, description }` on `PlanStep` so checking off todos never triggers false downstream spec drift.
