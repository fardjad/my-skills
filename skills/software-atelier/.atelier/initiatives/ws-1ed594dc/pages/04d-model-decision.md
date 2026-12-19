---
slug: 04d-model-decision
type: domain-entity
phase: model
status: approved
order: 44
parentSlug: 04-domain-model-and-invariants
title: "Model: Decision (Living Verdict)"
summary: In-place decision record with reversal-cost triage and transitive
  dependency staleness.
updatedAt: 2026-12-19T20:39:47.445Z
---

Back to [Domain Model index](page:04-domain-model-and-invariants).

## Purpose

Decisions capture tradeoffs in place instead of appending conflicting ADRs. Reversal-cost triage separates fast cheap defaults from hard one-way doors that deserve deliberate human sign-off.

## Schema

```ts
export type ReversalCost = "cheap" | "hard";
export type DecisionStatus = "proposed" | "accepted" | "stale" | "superseded";

export interface Decision {
  readonly id: string;           // e.g. "DEC-008"
  readonly title: string;
  readonly verdict: string;
  readonly rationale: string;
  readonly reversalCost: ReversalCost;
  readonly status: DecisionStatus;
  readonly dependsOn: readonly string[];
  readonly phase: PhaseId;
  readonly updatedAt: string;
}
```

## Invariants

1. Transitive staleness: changing a Decision's verdict walks the reverse `dependsOn` graph (`propagateDecisionStaleness`) and marks every downstream Decision `stale`.
2. Zero stale one-way doors at handoff: a phase's `decisions-all-resolved` criterion fails if any `hard` decision is `proposed` or `stale`.

## Snippet

```ts
// Transitive staleness propagation (pure domain function in src/model/decisions.ts)
const updated = propagateDecisionStaleness(allDecisions, "DEC-004", nowIso());
```
