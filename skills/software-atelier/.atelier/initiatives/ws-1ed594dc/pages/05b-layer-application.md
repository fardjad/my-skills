---
slug: 05b-layer-application
type: layer-responsibility
phase: model
status: approved
order: 52
parentSlug: 05-use-cases-and-boundaries
title: "Layer: Application & Ports (src/application/)"
summary: Use-case orchestration and outbound port interfaces isolating domain
  logic from adapters.
updatedAt: 2026-12-19T22:47:34.404Z
---

Back to [Code Layout & Architecture](page:05-use-cases-and-boundaries).

## Folder hierarchy

```text
src/application/
  atelier-service.ts          — Orchestrates initiatives, pages, decisions, comments, signals, plan, and reports
  ports/
    workspace-repository.ts   — Persistence port (swap filesystem for SQLite/Postgres/MongoDB without touching core)
    event-bus.ts              — Live-event port powering SSE workspace refresh and HMR notifications
```

## Responsibilities

- Coordinates every write across documents, decisions, comments, and signals while enforcing cross-aggregate invariants.
- Keeps `workspace` and `self-dev` comment queues isolated when flushing batches.
- Claims signals atomically (`pending -> acknowledged`) and resolves linked comments when `completeSignal` runs.
- Defines port interfaces without referencing any concrete storage engine or HTTP framework.

## Outbound port contracts (shapes only)

```ts
interface WorkspaceRepository {
  ensureInitialized(): Promise<WorkspaceConfig>;
  getSnapshot(): Promise<WorkspaceSnapshot>;
  listPages(): Promise<readonly PageDocument[]>;
  savePage(page: PageDocument): Promise<void>;
  listDecisions(): Promise<readonly Decision[]>;
  saveDecisions(decisions: readonly Decision[]): Promise<void>;
  listSignals(): Promise<readonly Signal[]>;
  saveSignals(signals: readonly Signal[]): Promise<void>;
}

interface EventBus {
  publish(event: LiveEvent): void;
  subscribe(listener: (event: LiveEvent) => void): () => void;
}
```

## Added Use Cases & Ports (v1 Complete)

- **Dependency & Drift**: `getDriftReport()`, `markArtifactsReconciled(ids?)` (also clears manual `stale` page status back to `draft`), `emitReconcileSignal(ids?)`.
- **Plan Execution Todos**: `updatePlanStepStatus(stepId, status, note?)`, `emitExecutePlanSignal(stepIds?)`, and diff-aware `savePlan()`.
- **Atelier Impact**: `getImpactReport()`, `saveImpactReport()` backed by `WorkspaceRepository.getImpactReport() / saveImpactReport()`.
- **Playbook Injection**: Injects `BUILTIN_PLAYBOOKS` from `src/playbooks/index.ts` into generic `mergePlaybooks()` without leaking concrete templates into `src/model/`.
