---
slug: 04e-model-signal-comment
type: domain-entity
phase: model
status: approved
order: 45
parentSlug: 04-domain-model-and-invariants
title: "Model: Comment & Signal"
summary: Context-anchored human feedback and the 3-state async signal protocol
  between UI and receiver.
updatedAt: 2026-12-19T22:47:34.261Z
---

Back to [Domain Model index](page:04-domain-model-and-invariants).

## Purpose

`Comment` captures anchored human feedback (text quote, heading section, diagram node/edge/region, frozen screen rectangle, or self-dev UI element). `Signal` is the receiver-agnostic message emitted to a listening CLI, MCP server, or backend service.

## Schema

```ts
export type CommentStatus = "queued" | "sent" | "resolved";
export type SignalTarget = "workspace" | "self-dev";
export type SignalStatus = "pending" | "acknowledged" | "completed";

export interface Comment {
  readonly id: string;
  readonly phase: PhaseId;
  readonly target: CommentTarget;
  readonly body: string;
  readonly author: "human" | "agent";
  readonly status: CommentStatus;
  readonly context?: CommentContext;
  readonly signalId?: string;
  readonly resolutionNote?: string;
  readonly createdAt: string;
  readonly resolvedAt?: string;
}

export interface Signal {
  readonly id: string;
  readonly mode: "single" | "batch";
  readonly signalTarget: SignalTarget;
  readonly items: readonly SignalItem[];
  readonly status: SignalStatus;
  readonly createdAt: string;
  readonly acknowledgedAt?: string;
  readonly completedAt?: string;
  readonly agentSummary?: string;
}
```

## Invariants

1. Queue isolation: flushing queued `workspace` comments never touches queued `self-dev` (`ui-element`) comments, and vice versa.
2. Single-claim pickup: `acknowledgeSignal` transitions `pending -> acknowledged` so duplicate listeners never claim the same signal.
3. Atomic resolution: `completeSignal` (`atelier ack`) marks every referenced comment `resolved` with `resolutionNote` and `resolvedAt`.

## Snippet

```ts
// 3-state lifecycle: pending -> acknowledged -> completed
const sig = await service.emitSignal({ mode: "single", signalTarget: "workspace", items });
await service.acknowledgeSignal(sig.id);
await service.completeSignal(sig.id, "Updated domain model pages");
```

## Plan Execution Signal (`execute-plan`)

- Added `"execute-plan"` to `SignalAction` (`src/model/signals.ts`).
- Emitted via `POST /api/plan/execute` (`Execute Remaining` or per-step `Run Step`) with `metadata.stepIds`, verification checks, and instructions for the agent to mark each step done via `atelier complete-step <step-id> --status done`.
