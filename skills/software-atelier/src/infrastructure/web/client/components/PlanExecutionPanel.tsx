import { Check, Circle, Clock, Play, ShieldCheck, Sparkles, Terminal, XCircle } from "lucide-react";
import { useState } from "react";
import type { ExecutablePlan, PlanStep, PlanStepStatus } from "../../../../model/index.ts";
import { executePlanSteps, updatePlanStep } from "../api.ts";

interface PlanExecutionPanelProps {
  readonly plan: ExecutablePlan | null;
  readonly onUpdated: () => void;
}

const STEP_BADGE: Record<
  PlanStepStatus,
  { readonly label: string; readonly bg: string; readonly fg: string; readonly border: string }
> = {
  done: {
    label: "Done",
    bg: "var(--positive-subtle)",
    fg: "var(--positive-text)",
    border: "var(--positive-text)",
  },
  "in-progress": {
    label: "In progress",
    bg: "var(--accent-subtle)",
    fg: "var(--accent-text)",
    border: "var(--accent-bg)",
  },
  blocked: {
    label: "Blocked",
    bg: "var(--danger-subtle)",
    fg: "var(--danger-text)",
    border: "var(--danger-text)",
  },
  pending: {
    label: "Todo",
    bg: "var(--bg-subtle)",
    fg: "var(--text-muted)",
    border: "var(--border-subtle)",
  },
};

export function PlanExecutionPanel({ plan, onUpdated }: PlanExecutionPanelProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);

  if (!plan) {
    return (
      <div id="section-plan" className="at-surface scroll-mt-20 border p-6">
        <h3 className="text-sm font-semibold">Executable Plan</h3>
        <p className="at-text-support mt-2 text-xs">
          No executable plan saved yet. Once discovery and modeling settle, compile the plan via{" "}
          <code>atelier save-plan</code>.
        </p>
      </div>
    );
  }

  const totalSteps = plan.steps.length;
  const doneSteps = plan.steps.filter((s) => (s.status ?? "pending") === "done").length;
  const remainingSteps = plan.steps.filter((s) => (s.status ?? "pending") !== "done");
  const pct = totalSteps === 0 ? 100 : Math.round((doneSteps / totalSteps) * 100);

  const toggleStep = async (step: PlanStep) => {
    const next: PlanStepStatus = (step.status ?? "pending") === "done" ? "pending" : "done";
    setBusyId(step.id);
    try {
      await updatePlanStep(step.id, next);
      onUpdated();
    } finally {
      setBusyId(null);
    }
  };

  const runSteps = async (stepIds?: readonly string[]) => {
    setLaunching(true);
    try {
      await executePlanSteps(stepIds);
      onUpdated();
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div id="section-plan" className="space-y-5 scroll-mt-20" data-atelier-component="plan-execution-panel">
      {/* Header + Progress + Execute All Remaining button */}
      <div className="at-surface border p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="at-text-muted font-mono text-[11px] uppercase tracking-wider">
              Executable Plan · Implementation Checklist
            </div>
            <h3 className="mt-1 text-base font-bold tracking-tight">{plan.title}</h3>
            <p className="at-text-support mt-1.5 text-sm leading-relaxed">{plan.intent}</p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {remainingSteps.length > 0 ? (
              <button
                type="button"
                disabled={launching}
                onClick={() => void runSteps()}
                data-atelier-component="execute-plan-btn"
                className="at-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                {launching
                  ? "Signaling Agent…"
                  : `Execute Remaining (${remainingSteps.length})`}
              </button>
            ) : (
              <span
                className="inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-semibold"
                style={{
                  backgroundColor: "var(--positive-subtle)",
                  borderColor: "var(--positive-text)",
                  color: "var(--positive-text)",
                }}
              >
                <Check className="h-3.5 w-3.5" />
                All {totalSteps} Steps Completed
              </span>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium">
              Execution Progress · {doneSteps} of {totalSteps} steps done
            </span>
            <span className="at-text-muted font-mono">{pct}%</span>
          </div>
          <div className="at-subtle h-2 w-full overflow-hidden">
            <div
              className="h-full transition-all"
              style={{
                width: `${pct}%`,
                backgroundColor:
                  remainingSteps.length === 0 ? "var(--positive-text)" : "var(--accent-bg)",
              }}
            />
          </div>
        </div>
      </div>

      {/* Interactive Todo Checklist */}
      {plan.steps.length > 0 && (
        <div id="plan-steps" className="at-surface scroll-mt-20 border p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold">Implementation Todo List ({doneSteps}/{totalSteps})</h4>
              <p className="at-text-muted mt-0.5 text-xs">
                New or modified plan steps automatically appear as Todo. Check off manually or send any step to the agent.
              </p>
            </div>
          </div>

          <div className="at-border-subtle mt-4 divide-y">
            {plan.steps.map((step, idx) => {
              const status: PlanStepStatus = step.status ?? "pending";
              const isDone = status === "done";
              const badge = STEP_BADGE[status];
              return (
                <div
                  key={step.id}
                  className="at-border-subtle flex items-start gap-3 py-3.5 first:pt-0 last:pb-0"
                >
                  <button
                    type="button"
                    disabled={busyId === step.id}
                    onClick={() => void toggleStep(step)}
                    aria-label={isDone ? `Mark ${step.title} pending` : `Mark ${step.title} done`}
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center border transition"
                    style={
                      isDone
                        ? {
                            backgroundColor: "var(--positive-subtle)",
                            borderColor: "var(--positive-text)",
                            color: "var(--positive-text)",
                          }
                        : {
                            backgroundColor: "var(--bg-subtle)",
                            borderColor: "var(--border-default)",
                            color: "var(--text-muted)",
                          }
                    }
                  >
                    {isDone ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : status === "in-progress" ? (
                      <Clock className="h-3 w-3" />
                    ) : status === "blocked" ? (
                      <XCircle className="h-3 w-3" />
                    ) : (
                      <Circle className="h-2.5 w-2.5 opacity-30" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="at-text-muted font-mono text-[11px]">#{idx + 1}</span>
                        <span
                          className={`text-sm font-medium ${isDone ? "line-through opacity-65" : ""}`}
                          style={{ color: "var(--text-default)" }}
                        >
                          {step.title}
                        </span>
                        <span
                          className="border px-1.5 py-0.5 text-[10px] font-semibold"
                          style={{
                            backgroundColor: badge.bg,
                            color: badge.fg,
                            borderColor: badge.border,
                          }}
                        >
                          {badge.label}
                        </span>
                      </div>

                      {!isDone && (
                        <button
                          type="button"
                          disabled={launching}
                          onClick={() => void runSteps([step.id])}
                          className="at-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold disabled:opacity-50"
                        >
                          <Sparkles className="h-3 w-3" style={{ color: "var(--accent-text)" }} />
                          Run Step
                        </button>
                      )}
                    </div>
                    {step.description && (
                      <p className="at-text-support mt-1 text-xs leading-relaxed">
                        {step.description}
                      </p>
                    )}
                    {step.note && (
                      <p className="at-text-muted mt-1 text-[11px]">Note: {step.note}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Domain Invariants — full-width, breathable, scannable */}
      {plan.invariants.length > 0 && (
        <div id="plan-invariants" className="at-surface scroll-mt-20 border p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck className="h-4 w-4" style={{ color: "var(--accent-text)" }} />
                Domain Invariants ({plan.invariants.length})
              </h4>
              <p className="at-text-muted mt-0.5 text-xs">
                Rules that must always hold true — never break these when implementing or refactoring.
              </p>
            </div>
          </div>

          <ol className="at-border-subtle mt-4 divide-y">
            {plan.invariants.map((inv, idx) => (
              <li
                key={inv}
                className="at-border-subtle flex items-start gap-3 py-3 first:pt-0 last:pb-0"
              >
                <span className="at-subtle at-text-muted mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center border px-1 font-mono text-[10px] font-semibold">
                  {idx + 1}
                </span>
                <p className="text-[13.5px] leading-relaxed" style={{ color: "var(--text-default)" }}>
                  {inv}
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Verification Checks — full-width, scannable command rows */}
      {plan.checks.length > 0 && (
        <div id="plan-checks" className="at-surface scroll-mt-20 border p-6">
          <h4 className="flex items-center gap-2 text-sm font-semibold">
            <Terminal className="h-4 w-4" style={{ color: "var(--accent-text)" }} />
            Verification Checks ({plan.checks.length})
          </h4>
          <p className="at-text-muted mt-0.5 text-xs">
            Deterministic commands that must pass before the build report can be marked passed.
          </p>

          <div className="at-border-subtle mt-4 divide-y">
            {plan.checks.map((chk) => (
              <div
                key={chk.id}
                className="at-border-subtle flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 flex-1">
                  <span
                    className="at-subtle inline-block border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase"
                    style={{ color: "var(--accent-text)" }}
                  >
                    {chk.kind}
                  </span>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed" style={{ color: "var(--text-default)" }}>
                    {chk.description}
                  </p>
                </div>
                {chk.command && (
                  <code className="at-subtle shrink-0 border px-2.5 py-1 font-mono text-xs">
                    {chk.command}
                  </code>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
