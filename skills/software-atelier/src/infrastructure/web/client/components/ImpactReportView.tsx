import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import {
  type EvaluatedImpactMeasure,
  type EvaluatedImpactReport,
  type ImpactVerdict,
  type MeasureStatus,
  PHASE_CATALOG,
  type RecordedImpactMeasure,
} from "../../../../model/index.ts";
import { emitSignal, saveImpactReport } from "../api.ts";

interface ImpactReportViewProps {
  readonly initiativeTitle: string;
  readonly report: EvaluatedImpactReport;
  readonly onSaved: () => void;
}

const VERDICT_META: Record<
  ImpactVerdict,
  {
    readonly label: string;
    readonly subtitle: string;
    readonly bg: string;
    readonly border: string;
    readonly fg: string;
  }
> = {
  validated: {
    label: "Atelier Paid Off",
    subtitle: "Measures show clear, measurable value across this initiative.",
    bg: "var(--positive-subtle)",
    border: "var(--positive-text)",
    fg: "var(--positive-text)",
  },
  partial: {
    label: "Mixed Impact",
    subtitle: "Most measures met target; a few areas still have room to improve.",
    bg: "var(--warn-subtle)",
    border: "var(--warn-border)",
    fg: "var(--warn-text)",
  },
  "not-validated": {
    label: "Low Impact",
    subtitle: "Observed results fell short of target — tighten the workflow or adjust approach.",
    bg: "var(--danger-subtle)",
    border: "var(--danger-text)",
    fg: "var(--danger-text)",
  },
  "insufficient-data": {
    label: "Gathering Evidence",
    subtitle: "Live telemetry and post-build observations will populate this view as you work.",
    bg: "var(--bg-subtle)",
    border: "var(--border-default)",
    fg: "var(--text-support)",
  },
};

const STATUS_BADGE: Record<
  MeasureStatus,
  { readonly label: string; readonly bg: string; readonly fg: string; readonly border: string }
> = {
  met: {
    label: "Met",
    bg: "var(--positive-subtle)",
    fg: "var(--positive-text)",
    border: "var(--positive-text)",
  },
  "at-risk": {
    label: "At risk",
    bg: "var(--warn-subtle)",
    fg: "var(--warn-text)",
    border: "var(--warn-border)",
  },
  missed: {
    label: "Missed",
    bg: "var(--danger-subtle)",
    fg: "var(--danger-text)",
    border: "var(--danger-text)",
  },
  pending: {
    label: "Pending",
    bg: "var(--bg-subtle)",
    fg: "var(--text-muted)",
    border: "var(--border-subtle)",
  },
};

function formatMs(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function ScoreRing({ met, evaluated }: { readonly met: number; readonly evaluated: number }) {
  const pct = evaluated === 0 ? 0 : Math.round((met / evaluated) * 100);
  const r = 38;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;
  const stroke =
    evaluated === 0
      ? "var(--border-default)"
      : pct >= 85
        ? "var(--positive-text)"
        : pct >= 40
          ? "var(--warn-text)"
          : "var(--danger-text)";

  return (
    <svg width="96" height="96" viewBox="0 0 96 96" className="shrink-0" aria-label={`Score ${pct}%`}>
      <circle cx="48" cy="48" r={r} fill="none" stroke="var(--border-subtle)" strokeWidth="6" />
      <circle
        cx="48"
        cy="48"
        r={r}
        fill="none"
        stroke={stroke}
        strokeWidth="6"
        strokeDasharray={`${dash} ${circ - dash}`}
        transform="rotate(-90 48 48)"
      />
      <text
        x="48"
        y="46"
        textAnchor="middle"
        fontSize="18"
        fontWeight="700"
        fill="var(--text-default)"
      >
        {evaluated === 0 ? "—" : `${pct}%`}
      </text>
      <text x="48" y="61" textAnchor="middle" fontSize="11" fill="var(--text-muted)">
        {met} of {evaluated} met
      </text>
    </svg>
  );
}

function PhaseReviewChart({ report }: { readonly report: EvaluatedImpactReport }) {
  const { commentsByPhase, humanCommentsTotal, highLeverageSharePercent } = report.telemetry;
  const maxCount = Math.max(1, ...commentsByPhase.map((b) => b.comments));

  return (
    <div className="at-surface border p-6">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <BarChart3 className="h-4 w-4" style={{ color: "var(--accent-text)" }} />
          Where Feedback Landed
        </h3>
        <span className="at-text-muted text-xs">
          {highLeverageSharePercent === null
            ? "No comments yet"
            : `${highLeverageSharePercent}% upstream`}
        </span>
      </div>
      <p className="at-text-muted mt-1 text-xs leading-relaxed">
        Comments in Discuss, Model, and Plan catch design issues while they are still cheap to fix.
      </p>

      <div className="mt-5 space-y-3.5">
        {commentsByPhase.map((bucket) => {
          const isHighLeverage =
            bucket.phase === "discuss" || bucket.phase === "model" || bucket.phase === "plan";
          const widthPct =
            humanCommentsTotal === 0 ? 0 : Math.round((bucket.comments / maxCount) * 100);
          return (
            <div key={bucket.phase} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium" style={{ color: "var(--text-default)" }}>
                  {PHASE_CATALOG[bucket.phase].shortLabel}
                  {isHighLeverage && (
                    <span
                      className="ml-2 text-[10px] font-medium"
                      style={{ color: "var(--accent-text)" }}
                    >
                      upstream
                    </span>
                  )}
                </span>
                <span className="at-text-muted tabular-nums">
                  {bucket.comments} ({bucket.sharePercent}%)
                </span>
              </div>
              <div className="at-subtle h-2 w-full overflow-hidden">
                <div
                  className="h-full transition-all"
                  style={{
                    width: `${widthPct}%`,
                    backgroundColor: isHighLeverage ? "var(--accent-bg)" : "var(--text-muted)",
                    opacity: bucket.comments === 0 ? 0 : 0.85,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SignalLatencyChart({ report }: { readonly report: EvaluatedImpactReport }) {
  const points = report.telemetry.signalLatencies.slice(-12);
  const targetMs = 5000;
  const maxMs = Math.max(targetMs, ...points.map((p) => p.pickupMs), 1000);
  const chartW = 420;
  const chartH = 148;
  const padL = 36;
  const padR = 12;
  const padT = 18;
  const padB = 24;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const targetY = padT + plotH * (1 - targetMs / maxMs);

  return (
    <div className="at-surface border p-6">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Clock className="h-4 w-4" style={{ color: "var(--accent-text)" }} />
          Signal Response Speed
        </h3>
        <span className="at-text-muted text-xs tabular-nums">
          median {formatMs(report.telemetry.medianPickupMs)} · p90{" "}
          {formatMs(report.telemetry.p90PickupMs)}
        </span>
      </div>
      <p className="at-text-muted mt-1 text-xs leading-relaxed">
        How quickly the listening agent picked up each signal from the UI (dashed line = 5 s target).
      </p>

      {points.length === 0 ? (
        <div className="at-subtle at-text-muted mt-5 border border-dashed p-8 text-center text-xs">
          No workspace signals recorded yet.
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${chartW} ${chartH}`}
          className="mt-4 w-full"
          role="img"
          aria-label="Signal pickup speed bar chart"
        >
          <line
            x1={padL}
            y1={padT + plotH}
            x2={chartW - padR}
            y2={padT + plotH}
            stroke="var(--border-default)"
            strokeWidth="1"
          />
          <line
            x1={padL}
            y1={targetY}
            x2={chartW - padR}
            y2={targetY}
            stroke="var(--positive-text)"
            strokeWidth="1"
            strokeDasharray="4 4"
            opacity="0.7"
          />
          <text x={padL - 6} y={targetY + 3} textAnchor="end" fontSize="10" fill="var(--positive-text)">
            5s
          </text>
          <text x={padL - 6} y={padT + plotH + 3} textAnchor="end" fontSize="10" fill="var(--text-muted)">
            0
          </text>

          {points.map((pt, idx) => {
            const slotW = plotW / points.length;
            const barW = Math.max(10, Math.min(22, slotW - 8));
            const barH = Math.max(4, (pt.pickupMs / maxMs) * plotH);
            const x = padL + idx * slotW + (slotW - barW) / 2;
            const y = padT + plotH - barH;
            const underTarget = pt.pickupMs < targetMs;
            return (
              <g key={pt.id}>
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  fill={underTarget ? "var(--positive-text)" : "var(--warn-text)"}
                  opacity="0.82"
                >
                  <title>{`${pt.id}: ${formatMs(pt.pickupMs)} pickup${
                    pt.turnaroundMs !== null ? ` · ${formatMs(pt.turnaroundMs)} total` : ""
                  }`}</title>
                </rect>
                <text
                  x={x + barW / 2}
                  y={y - 5}
                  textAnchor="middle"
                  fontSize="9"
                  fill="var(--text-muted)"
                >
                  {pt.pickupMs < 1000 ? `${pt.pickupMs}` : `${(pt.pickupMs / 1000).toFixed(1)}s`}
                </text>
                <text
                  x={x + barW / 2}
                  y={chartH - 6}
                  textAnchor="middle"
                  fontSize="9"
                  fill="var(--text-muted)"
                >
                  #{idx + 1}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

export function ImpactReportView({
  initiativeTitle,
  report,
  onSaved,
}: ImpactReportViewProps) {
  const [editing, setEditing] = useState(false);
  const [summary, setSummary] = useState(report.summary);
  const [verdictOverride, setVerdictOverride] = useState<ImpactVerdict | "auto">(
    report.verdictOverridden ? report.verdict : "auto",
  );
  const [draftMeasures, setDraftMeasures] = useState<RecordedImpactMeasure[]>(() =>
    report.measures.map((m) => ({
      id: m.id,
      metric: m.metric,
      target: m.target,
      observed: m.observed,
      status: m.status,
      ...(m.baseline ? { baseline: m.baseline } : {}),
      ...(m.timeframe ? { timeframe: m.timeframe } : {}),
      ...(m.evidence ? { evidence: m.evidence } : {}),
      ...(m.numericValue !== undefined ? { numericValue: m.numericValue } : {}),
      ...(m.numericTarget !== undefined ? { numericTarget: m.numericTarget } : {}),
      ...(m.unit ? { unit: m.unit } : {}),
    })),
  );
  const [saving, setSaving] = useState(false);

  const meta = VERDICT_META[report.verdict];

  const startEdit = () => {
    setSummary(report.summary);
    setVerdictOverride(report.verdictOverridden ? report.verdict : "auto");
    setDraftMeasures(
      report.measures.map((m) => ({
        id: m.id,
        metric: m.metric,
        target: m.target,
        observed: m.observed,
        status: m.status,
        ...(m.baseline ? { baseline: m.baseline } : {}),
        ...(m.timeframe ? { timeframe: m.timeframe } : {}),
        ...(m.evidence ? { evidence: m.evidence } : {}),
        ...(m.numericValue !== undefined ? { numericValue: m.numericValue } : {}),
        ...(m.numericTarget !== undefined ? { numericTarget: m.numericTarget } : {}),
        ...(m.unit ? { unit: m.unit } : {}),
      })),
    );
    setEditing(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveImpactReport({
        summary: summary.trim(),
        overallVerdict: verdictOverride === "auto" ? null : verdictOverride,
        recordedMeasures: draftMeasures.filter((m) => m.metric.trim() && m.target.trim()),
      });
      setEditing(false);
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  const addMeasure = () => {
    setDraftMeasures((prev) => [
      ...prev,
      {
        id: `m-${Date.now().toString(36)}`,
        metric: "",
        target: "",
        observed: "",
        status: "pending",
      },
    ]);
  };

  const updateMeasure = (idx: number, patch: Partial<RecordedImpactMeasure>) => {
    setDraftMeasures((prev) => prev.map((m, i) => (i === idx ? { ...m, ...patch } : m)));
  };

  const removeMeasure = (idx: number) => {
    setDraftMeasures((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-8" data-atelier-component="impact-report-view">
      {/* Cozy Hero Summary Card */}
      <div className="at-surface border p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold tracking-tight">Atelier Impact</h2>
            <span
              className="inline-flex items-center gap-1.5 border px-2.5 py-0.5 text-xs font-semibold"
              style={{
                backgroundColor: meta.bg,
                borderColor: meta.border,
                color: meta.fg,
              }}
            >
              {report.verdict === "validated" ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : report.verdict === "not-validated" || report.verdict === "partial" ? (
                <AlertTriangle className="h-3.5 w-3.5" />
              ) : (
                <Activity className="h-3.5 w-3.5" />
              )}
              {meta.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void emitSignal({
                  mode: "single",
                  signalTarget: "workspace",
                  items: [
                    {
                      action: "update-downstream",
                      phase: "report",
                      target: {
                        kind: "page",
                        id: "impact-report",
                        label: "Atelier Impact",
                      },
                      message:
                        "Audit all impact measures against live repo & workspace evidence and update the Atelier Impact report via `atelier save-impact-report`.",
                    },
                  ],
                })
              }
              className="at-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Refresh with Agent
            </button>
            {!editing && (
              <button
                type="button"
                onClick={startEdit}
                className="at-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Notes
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-col items-start gap-6 sm:flex-row sm:items-center">
          <ScoreRing met={report.metCount} evaluated={report.evaluatedCount} />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="at-text-muted text-xs">{initiativeTitle}</div>
            <p className="at-text-support text-[15px] leading-relaxed">
              {report.summary || meta.subtitle}
            </p>
          </div>
        </div>

        {/* 4 Clean Stat Tiles */}
        <div className="at-border-subtle mt-6 grid grid-cols-2 gap-4 border-t pt-5 sm:grid-cols-4">
          <div>
            <div className="at-text-muted text-xs">One-Way Doors</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">
              {report.telemetry.hardDecisionsAccepted}/{report.telemetry.hardDecisionsTotal}
            </div>
            <div className="at-text-muted mt-0.5 text-xs">
              {report.telemetry.hardDecisionsPendingOrStale === 0
                ? "All settled"
                : `${report.telemetry.hardDecisionsPendingOrStale} open or stale`}
            </div>
          </div>

          <div>
            <div className="at-text-muted text-xs">Upstream Critique</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">
              {report.telemetry.highLeverageSharePercent === null
                ? "—"
                : `${report.telemetry.highLeverageSharePercent}%`}
            </div>
            <div className="at-text-muted mt-0.5 text-xs">
              {report.telemetry.highLeverageComments} of {report.telemetry.humanCommentsTotal}{" "}
              comments
            </div>
          </div>

          <div>
            <div className="at-text-muted text-xs">Median Pickup</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">
              {formatMs(report.telemetry.medianPickupMs)}
            </div>
            <div className="at-text-muted mt-0.5 text-xs">
              {report.telemetry.signalLatencies.length} signals measured
            </div>
          </div>

          <div>
            <div className="at-text-muted text-xs">Docs in Sync</div>
            <div className="mt-1 text-2xl font-bold tabular-nums">
              {report.telemetry.driftFresh}/{report.telemetry.driftTotal}
            </div>
            <div className="at-text-muted mt-0.5 text-xs">
              {report.telemetry.driftStale === 0
                ? "Zero drift"
                : `${report.telemetry.driftStale} need sync`}
            </div>
          </div>
        </div>
      </div>

      {/* 2 Calm Visual Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <PhaseReviewChart report={report} />
        <SignalLatencyChart report={report} />
      </div>

      {/* Clean, Scannable Measures List */}
      <div className="at-surface border p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Impact Measures</h3>
            <p className="at-text-muted mt-0.5 text-xs">
              Live workspace telemetry combined with recorded post-build observations.
            </p>
          </div>
          {editing && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addMeasure}
                className="at-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="at-btn-primary inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? "Saving…" : "Save"}
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="at-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold"
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </button>
            </div>
          )}
        </div>

        {editing ? (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="md:col-span-2">
                <label className="at-text-muted mb-1 block text-xs font-medium">Summary</label>
                <textarea
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Was Atelier useful on this initiative? What worked and what didn't?"
                  className="at-input w-full p-2.5 text-sm leading-relaxed"
                />
              </div>
              <div>
                <label className="at-text-muted mb-1 block text-xs font-medium">Verdict</label>
                <select
                  value={verdictOverride}
                  onChange={(e) => setVerdictOverride(e.target.value as ImpactVerdict | "auto")}
                  className="at-input w-full px-2.5 py-2 text-xs"
                >
                  <option value="auto">Auto-compute from measures</option>
                  <option value="validated">Atelier Paid Off</option>
                  <option value="partial">Mixed Impact</option>
                  <option value="not-validated">Low Impact</option>
                  <option value="insufficient-data">Gathering Evidence</option>
                </select>
              </div>
            </div>

            <div className="space-y-3">
              {draftMeasures.map((m, idx) => (
                <div
                  key={m.id}
                  className="at-subtle grid grid-cols-1 gap-2.5 border p-3.5 md:grid-cols-12"
                >
                  <input
                    value={m.metric}
                    onChange={(e) => updateMeasure(idx, { metric: e.target.value })}
                    placeholder="Measure name"
                    className="at-input px-2.5 py-1.5 text-xs md:col-span-4"
                  />
                  <input
                    value={m.target}
                    onChange={(e) => updateMeasure(idx, { target: e.target.value })}
                    placeholder="Target"
                    className="at-input px-2.5 py-1.5 text-xs md:col-span-3"
                  />
                  <input
                    value={m.observed}
                    onChange={(e) => updateMeasure(idx, { observed: e.target.value })}
                    placeholder="Observed outcome"
                    className="at-input px-2.5 py-1.5 text-xs md:col-span-3"
                  />
                  <select
                    value={m.status}
                    onChange={(e) =>
                      updateMeasure(idx, { status: e.target.value as MeasureStatus })
                    }
                    className="at-input px-2 py-1.5 text-xs md:col-span-1"
                  >
                    <option value="met">Met</option>
                    <option value="at-risk">At risk</option>
                    <option value="missed">Missed</option>
                    <option value="pending">Pending</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => removeMeasure(idx)}
                    className="at-btn-secondary flex items-center justify-center px-2 py-1.5 text-xs md:col-span-1"
                    aria-label="Remove measure"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  <input
                    value={m.evidence ?? ""}
                    onChange={(e) => updateMeasure(idx, { evidence: e.target.value })}
                    placeholder="Evidence or verification command (optional)"
                    className="at-input px-2.5 py-1.5 text-xs md:col-span-12"
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="at-border-subtle mt-5 divide-y">
            {report.measures.map((m: EvaluatedImpactMeasure) => {
              const badge = STATUS_BADGE[m.status];
              return (
                <div key={m.id} className="at-border-subtle py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium" style={{ color: "var(--text-default)" }}>
                      {m.metric}
                    </span>
                    <span
                      className="border px-2 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: badge.bg,
                        color: badge.fg,
                        borderColor: badge.border,
                      }}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-6 gap-y-1 text-xs">
                    <span className="at-text-muted">
                      Target: <span className="at-text-support">{m.target}</span>
                    </span>
                    <span className="at-text-muted">
                      Observed:{" "}
                      <span className="font-medium" style={{ color: "var(--text-default)" }}>
                        {m.observed}
                      </span>
                    </span>
                  </div>
                  {m.evidence && (
                    <div className="at-text-muted mt-1 text-[11px]">{m.evidence}</div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
