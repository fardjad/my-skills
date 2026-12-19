---
slug: 04-domain-model-and-invariants
type: domain-model
phase: model
status: approved
order: 40
title: DDD — Domain Model & Invariants
summary: Domain aggregate index with TypeScript type summaries and links to
  dedicated per-model pages.
guidance: Human review has highest leverage here. Keep the domain model
  technology-agnostic and define invariants precisely enough to test
  deterministically.
updatedAt: 2026-12-19T22:47:34.116Z
---

## Aggregate map

[[diagram:diag-domain-model]]

## Core models

Each core model has its own page with full TypeScript schema, invariants, state transitions, and editable snippets:

| Model | Role | Dedicated page |
| --- | --- | --- |
| `Playbook` | Reusable container of phases, completion criteria, templates, and plan compiler rules | [Model: Playbook](page:04a-model-playbook) |
| `Initiative` | Isolated planning and delivery effort inside a repository workspace | [Model: Initiative](page:04b-model-initiative) |
| `DocumentTemplate` & `PageDocument` | Declarative doc blueprint and its persisted Markdown + frontmatter instance | [Model: DocumentTemplate & PageDocument](page:04c-model-document-template) |
| `Decision` | Living verdict with reversal-cost triage and transitive `dependsOn` staleness | [Model: Decision (Living Verdict)](page:04d-model-decision) |
| `Comment` & `Signal` | Anchored feedback and 3-state async signal protocol (`pending -> acknowledged -> completed`) | [Model: Comment & Signal](page:04e-model-signal-comment) |

### Quick type overview

```ts
type Workspace = { activeInitiativeId: string; initiatives: Initiative[] };
type Initiative = { config: WorkspaceConfig; pages: PageDocument[]; decisions: Decision[]; comments: Comment[]; diagrams: Diagram[]; glossary: GlossaryTerm[]; plan: ExecutablePlan | null; report: BuildReport | null };
type Signal = { id: string; mode: "single" | "batch"; signalTarget: "workspace" | "self-dev"; items: SignalItem[]; status: "pending" | "acknowledged" | "completed" };
```

## Cross-model invariants

1. Every Initiative keeps `discover` and `plan` enabled (`normalizeEnabledPhases`).
2. Updating a Decision's verdict transitively marks downstream dependents `stale` (`propagateDecisionStaleness`).
3. Flushing `workspace` comments never consumes `self-dev` comments, and vice versa.
4. Acknowledging a Signal via `atelier ack` atomically resolves every comment referenced by that signal.
5. Files under `src/model/` never import from `src/application/` or `src/infrastructure/`.

## Additional Pure Core Modules (v1 Complete)

- **`src/model/dependencies.ts`**: `ArtifactId`, `DependencyBaseline`, `ArtifactDriftNode`, `InitiativeDriftReport`, `buildArtifactDependencyGraph()`, `evaluateDependencyDrift()` (including manual `status === "stale"` flagging), `recordArtifactBaseline()`.
- **`src/model/impact-report.ts`**: `ImpactReportDocument`, `RecordedImpactMeasure`, `EvaluatedImpactReport`, `InitiativeTelemetry`, `evaluateImpactReport()`.
