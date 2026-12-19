import { CheckCircle2, Loader2, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { Signal } from "../../../../model/index.ts";
import { cancelSignal } from "../api.ts";

interface AgentActivityBarProps {
  readonly activeSignals: readonly Signal[];
  readonly latestCompleted: Signal | null;
  readonly onCancelled?: () => void;
}

function formatSignalSummary(sig: Signal): string {
  const first = sig.items[0];
  if (!first) return sig.id;
  const targetLabel = first.target?.label ? ` · ${first.target.label}` : "";
  const extra = sig.items.length > 1 ? ` (+${sig.items.length - 1} more)` : "";
  switch (first.action) {
    case "fetch-source":
      return `Grounding in repo${targetLabel}`;
    case "grill":
      return `Grilling${targetLabel}`;
    case "update-downstream":
      return `Updating downstream${targetLabel}`;
    case "fix-machinery":
      return `Fixing machinery${targetLabel}`;
    case "answer-question":
      return `Processing answer${targetLabel}`;
    case "self-dev-edit":
      return `Self-Dev UI edit${targetLabel}${extra}`;
    case "batch-comments":
      return `Processing ${sig.items.length} queued comments`;
    default:
      return `${first.message.slice(0, 72)}${first.message.length > 72 ? "…" : ""}${extra}`;
  }
}

export function AgentActivityBar({
  activeSignals,
  latestCompleted,
  onCancelled,
}: AgentActivityBarProps) {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [dismissedCompletedId, setDismissedCompletedId] = useState<string | null>(null);
  const [showCompleted, setShowCompleted] = useState<Signal | null>(null);

  const primary = activeSignals[0] ?? null;

  // Live elapsed seconds counter while waiting on an active signal
  useEffect(() => {
    if (!primary) {
      setElapsedSec(0);
      return;
    }
    const startMs = new Date(primary.createdAt).getTime();
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [primary?.id, primary?.createdAt]);

  // Briefly display a completion confirmation banner whenever a signal finishes
  useEffect(() => {
    if (!latestCompleted || latestCompleted.id === dismissedCompletedId) return;
    if (!latestCompleted.completedAt) return;
    const ageMs = Date.now() - new Date(latestCompleted.completedAt).getTime();
    if (ageMs > 8000) return;
    setShowCompleted(latestCompleted);
    const timer = setTimeout(() => {
      setShowCompleted((cur) => (cur?.id === latestCompleted.id ? null : cur));
    }, Math.max(1500, 7000 - ageMs));
    return () => clearTimeout(timer);
  }, [latestCompleted?.id, latestCompleted?.completedAt, dismissedCompletedId]);

  if (primary) {
    const isWorking = primary.status === "acknowledged";
    const statusText = isWorking
      ? "Agent working"
      : "Waiting for agent listener";

    return (
      <div
        data-atelier-component="agent-activity-bar"
        className="flex shrink-0 items-center justify-between gap-3 border-b px-5 py-2 text-xs"
        style={{
          backgroundColor: isWorking ? "var(--accent-subtle)" : "var(--warn-subtle)",
          borderColor: isWorking ? "var(--accent-bg)" : "var(--warn-border)",
          color: isWorking ? "var(--accent-text)" : "var(--warn-text)",
        }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          <span className="shrink-0 font-bold tracking-wide uppercase">
            {statusText}
          </span>
          <span className="truncate opacity-90">{formatSignalSummary(primary)}</span>
          {activeSignals.length > 1 && (
            <span className="shrink-0 border px-1.5 py-0.5 font-mono text-[10px] font-semibold">
              +{activeSignals.length - 1} queued
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <span className="font-mono text-[11px] opacity-80">
            {primary.id} · {elapsedSec}s
          </span>
          <button
            type="button"
            disabled={cancellingId === primary.id}
            onClick={async () => {
              setCancellingId(primary.id);
              try {
                await cancelSignal(primary.id);
                onCancelled?.();
              } finally {
                setCancellingId(null);
              }
            }}
            className="border px-2 py-0.5 text-[11px] font-semibold hover:opacity-80 disabled:opacity-40"
            style={{
              borderColor: isWorking ? "var(--accent-bg)" : "var(--warn-border)",
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  if (showCompleted) {
    return (
      <div
        data-atelier-component="agent-activity-bar"
        className="flex shrink-0 items-center justify-between gap-3 border-b px-5 py-2 text-xs"
        style={{
          backgroundColor: "var(--positive-subtle)",
          borderColor: "var(--positive-text)",
          color: "var(--positive-text)",
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span className="shrink-0 font-bold uppercase">Agent finished</span>
          <span className="truncate">
            {showCompleted.agentSummary ?? formatSignalSummary(showCompleted)}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            setDismissedCompletedId(showCompleted.id);
            setShowCompleted(null);
          }}
          className="shrink-0 p-0.5 hover:opacity-75"
          aria-label="Dismiss"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return null;
}
