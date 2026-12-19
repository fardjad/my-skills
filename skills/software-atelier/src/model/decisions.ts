import type { PhaseId } from "./workspace.ts";

export type ReversalCost = "cheap" | "hard";

export type DecisionStatus = "proposed" | "accepted" | "stale";

export interface Decision {
  readonly id: string;
  readonly title: string;
  readonly verdict: string;
  readonly rationale: string;
  readonly reversalCost: ReversalCost;
  readonly status: DecisionStatus;
  readonly dependsOn: readonly string[];
  readonly linkedPhases: readonly PhaseId[];
  readonly updatedAt: string;
}

/**
 * Pure domain invariant: when a decision is edited in place (or a source invalidates it),
 * all transitive dependents become `stale` so downstream review is surfaced.
 */
export function propagateDecisionStaleness(
  decisions: readonly Decision[],
  changedId: string,
  now: string,
): readonly Decision[] {
  const staleIds = new Set<string>();
  const queue: string[] = [changedId];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    for (const d of decisions) {
      if (d.id !== changedId && !staleIds.has(d.id) && d.dependsOn.includes(current)) {
        staleIds.add(d.id);
        queue.push(d.id);
      }
    }
  }

  if (staleIds.size === 0) {
    return decisions;
  }

  return decisions.map((d) =>
    staleIds.has(d.id)
      ? { ...d, status: "stale" as const, updatedAt: now }
      : d,
  );
}
