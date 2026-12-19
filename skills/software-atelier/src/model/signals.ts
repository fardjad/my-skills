import type { CommentTarget, PhaseId } from "./workspace.ts";

export type SignalMode = "single" | "batch";

export type SignalTarget = "workspace" | "self-dev";

export type SignalAction =
  | "comment"
  | "batch-comments"
  | "answer-question"
  | "grill"
  | "fetch-source"
  | "update-downstream"
  | "execute-plan"
  | "fix-machinery"
  | "self-dev-edit";

export interface SignalItem {
  readonly action: SignalAction;
  readonly phase?: PhaseId;
  readonly target?: CommentTarget;
  readonly message: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface Signal {
  readonly id: string;
  readonly mode: SignalMode;
  readonly signalTarget: SignalTarget;
  readonly items: readonly SignalItem[];
  readonly status: "pending" | "acknowledged" | "completed";
  readonly createdAt: string;
  readonly acknowledgedAt?: string;
  readonly completedAt?: string;
  readonly agentSummary?: string;
}
