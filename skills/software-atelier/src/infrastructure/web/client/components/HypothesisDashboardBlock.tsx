import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  Sparkles,
  Target,
  Terminal,
} from "lucide-react";
import type {
  EvaluatedImpactMeasure,
  EvaluatedImpactReport,
  ExecutablePlan,
  MeasureStatus,
} from "../../../../model/index.ts";
import { emitSignal } from "../api.ts";

interface HypothesisDashboardBlockProps {
  readonly initiativeTitle: string;
  readonly plan: ExecutablePlan | null;
  readonly impactReport: EvaluatedImpactReport;
  readonly pageBody?: string;
}

interface HypothesisRow {
  readonly id: string;
  readonly metric: string;
  readonly target: string;
  readonly timeframe?: string;
  readonly dataSource?: string;
  readonly extractionTool?: string;
  readonly observed: string;
  readonly status: MeasureStatus;
  readonly evidence?: string;
  readonly progressPercent: number;
}

const STATUS_STYLE: Record<
  MeasureStatus,
  {
    readonly label: string;
    readonly bg: string;
    readonly fg: string;
    readonly border: string;
    readonly bar: string;
  }
> = {
  met: {
    label: "Met",
    bg: "var(--positive-subtle)",
    fg: "var(--positive-text)",
    border: "var(--positive-text)",
    bar: "var(--positive-text)",
  },
  "at-risk": {
    label: "At risk",
    bg: "var(--warn-subtle)",
    fg: "var(--warn-text)",
    border: "var(--warn-border)",
    bar: "var(--warn-text)",
  },
  missed: {
    label: "Missed",
    bg: "var(--danger-subtle)",
    fg: "var(--danger-text)",
    border: "var(--danger-text)",
    bar: "var(--danger-text)",
  },
  pending: {
    label: "Pending",
    bg: "var(--bg-subtle)",
    fg: "var(--text-muted)",
    border: "var(--border-subtle)",
    bar: "var(--border-default)",
  },
};

function computeProgress(m: EvaluatedImpactMeasure | undefined, status: MeasureStatus): number {
  if (status === "met") return 100;
  if (status === "pending") return 8;
  if (
    m?.numericValue !== undefined &&
    m.numericTarget !== undefined &&
    m.numericTarget > 0
  ) {
    if (m.unit === "ms") {
      // Lower is better
      return Math.max(12, Math.min(100, Math.round((m.numericTarget / Math.max(1, m.numericValue)) * 100)));
    }
    return Math.max(8, Math.min(100, Math.round((m.numericValue / m.numericTarget) * 100)));
  }
  return status === "at-risk" ? 55 : 22;
}

/**
 * Fallback parser for a `| Measure | ... | Target |` Markdown table when an ExecutablePlan
 * hasn't been compiled yet, so the dashboard still lights up in early Discover.
 */
function extractMarkdownMeasures(body: string | undefined): readonly {
  readonly id: string;
  readonly metric: string;
  readonly target: string;
}[] {
  if (!body) return [];
  const lines = body.split("\n");
  const rows: { id: string; metric: string; target: string }[] = [];
  let inTable = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line.startsWith("|")) {
      if (inTable) break;
      continue;
    }
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());
    if (cells.length < 2) continue;
    if (cells.every((c) => /^[-:\s]+$/.test(c))) {
      inTable = true;
      continue;
    }
    if (!inTable) continue;
    const metric = (cells[0] ?? "").replace(/\*\*/g, "").trim();
    const target = (cells[cells.length - 1] ?? "").replace(/\*\*/g, "").trim();
    if (metric && target && metric !== "Primary outcome") {
      rows.push({ id: `md-${rows.length + 1}`, metric, target });
    }
  }
  return rows;
}

function buildHypothesisRows(
  plan: ExecutablePlan | null,
  impactReport: EvaluatedImpactReport,
  pageBody?: string,
): readonly HypothesisRow[] {
  const evaluatedById = new Map<string, EvaluatedImpactMeasure>();
  for (const m of impactReport.measures) {
    evaluatedById.set(m.id, m);
  }

  if (plan && plan.measures.length > 0) {
    return plan.measures.map((pm) => {
      const ev = evaluatedById.get(pm.id);
      const status: MeasureStatus = ev?.status ?? "pending";
      const dataSource = pm.dataSource ?? ev?.dataSource;
      const extractionTool = pm.extractionTool ?? ev?.extractionTool;
      return {
        id: pm.id,
        metric: pm.metric,
        target: pm.target,
        timeframe: pm.timeframe,
        ...(dataSource ? { dataSource } : {}),
        ...(extractionTool ? { extractionTool } : {}),
        observed: ev?.observed ?? "Awaiting agent extraction",
        status,
        ...(ev?.evidence ? { evidence: ev.evidence } : {}),
        progressPercent: computeProgress(ev, status),
      };
    });
  }

  const mdRows = extractMarkdownMeasures(pageBody);
  return mdRows.map((mr) => ({
    id: mr.id,
    metric: mr.metric,
    target: mr.target,
    observed: "Defined in Discover — compile Plan to track",
    status: "pending" as const,
    progressPercent: 10,
  }));
}

function MiniScoreRing({ met, total }: { readonly met: number; readonly total: number }) {
  const pct = total === 0 ? 0 : Math.round((met / total) * 100);
  const r = 30;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;
  const stroke =
    total === 0
      ? "var(--border-default)"
      : pct >= 85
        ? "var(--positive-text)"
        : pct >= 40
          ? "var(--warn-text)"
          : "var(--danger-text)";

  return (
    <svg width="74" height="74" viewBox="0 0 74 74" className="shrink-0" aria-label={`Hypotheses ${pct}%`}>
      <circle cx="37" cy="37" r={r} fill="none" stroke="var(--border-subtle)" strokeWidth="5.5" />
      <circle
        cx="37"
        cy="37"
        r={r}
        fill="none"
        stroke={stroke}
        strokeWidth="5.5"
        strokeDasharray={`${dash} ${circ - dash}`}
        transform="rotate(-90 37 37)"
      />
      <text x="37" y="36" textAnchor="middle" fontSize="14" fontWeight="700" fill="var(--text-default)">
        {total === 0 ? "—" : `${pct}%`}
      </text>
      <text x="37" y="49" textAnchor="middle" fontSize="9.5" fill="var(--text-muted)">
        {met}/{total} met
      </text>
    </svg>
  );
}

export function HypothesisDashboardBlock({
  initiativeTitle,
  plan,
  impactReport,
  pageBody,
}: HypothesisDashboardBlockProps) {
  const rows = buildHypothesisRows(plan, impactReport, pageBody);
  const evaluated = rows.filter((r) => r.status !== "pending");
  const metCount = evaluated.filter((r) => r.status === "met").length;
  const atRiskOrMissed = evaluated.filter(
    (r) => r.status === "at-risk" || r.status === "missed",
  ).length;

  const badge =
    evaluated.length === 0
      ? { label: "Awaiting Outcomes", style: STATUS_STYLE.pending }
      : metCount === evaluated.length
        ? { label: "Hypotheses Proven", style: STATUS_STYLE.met }
        : metCount > 0
          ? { label: "Partially Proven", style: STATUS_STYLE["at-risk"] }
          : { label: "Needs Attention", style: STATUS_STYLE.missed };

  return (
    <div
      data-atelier-component="hypothesis-dashboard-block"
      className="at-surface border p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <MiniScoreRing met={metCount} total={evaluated.length} />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold">
                <Target className="h-4 w-4" style={{ color: "var(--accent-text)" }} />
                Initiative Hypothesis Dashboard
              </h4>
              <span
                className="inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] font-semibold"
                style={{
                  backgroundColor: badge.style.bg,
                  color: badge.style.fg,
                  borderColor: badge.style.border,
                }}
              >
                {badge.label === "Hypotheses Proven" ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : badge.label === "Awaiting Outcomes" ? (
                  <Activity className="h-3 w-3" />
                ) : (
                  <AlertTriangle className="h-3 w-3" />
                )}
                {badge.label}
              </span>
            </div>
            <p className="at-text-muted mt-1 text-xs leading-relaxed">
              Live proof scorecard for <strong>{initiativeTitle}</strong> — {rows.length} hypothesis{" "}
              {rows.length === 1 ? "measure" : "measures"} tracked
              {atRiskOrMissed > 0 ? ` · ${atRiskOrMissed} below target` : ""}.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            const sourcePlan = rows
              .map(
                (r) =>
                  `- ${r.metric} | source: ${r.dataSource ?? "unspecified"} | tool: ${r.extractionTool ?? "inspect appropriate repo/MCP tool"} | target: ${r.target}`,
              )
              .join("\n");
            void emitSignal({
              mode: "single",
              signalTarget: "workspace",
              items: [
                {
                  action: "fetch-source",
                  phase: "report",
                  target: {
                    kind: "page",
                    id: "hypothesis-dashboard",
                    label: "Initiative Hypothesis Dashboard",
                  },
                  message: `Extract live evidence for each hypothesis measure using its specified data source and tool, then update the report via \`atelier save-impact-report\`:\n${sourcePlan}`,
                  metadata: {
                    measures: rows.map((r) => ({
                      id: r.id,
                      metric: r.metric,
                      dataSource: r.dataSource ?? null,
                      extractionTool: r.extractionTool ?? null,
                      target: r.target,
                    })),
                  },
                },
              ],
            });
          }}
          className="at-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Extract &amp; Verify with Agent
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="at-subtle at-text-muted mt-4 border border-dashed p-5 text-center text-xs">
          Define quantifiable measures in this document or compile the Executable Plan to populate the hypothesis dashboard.
        </div>
      ) : (
        <div className="at-border-subtle mt-5 divide-y">
          {rows.map((row) => {
            const st = STATUS_STYLE[row.status];
            return (
              <div key={row.id} className="at-border-subtle py-3.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold" style={{ color: "var(--text-default)" }}>
                    {row.metric}
                  </span>
                  <span
                    className="border px-1.5 py-0.5 text-[10px] font-semibold"
                    style={{
                      backgroundColor: st.bg,
                      color: st.fg,
                      borderColor: st.border,
                    }}
                  >
                    {st.label}
                  </span>
                </div>

                {/* Target progress bar */}
                <div className="at-subtle mt-2 h-1.5 w-full overflow-hidden">
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${row.progressPercent}%`,
                      backgroundColor: st.bar,
                      opacity: row.status === "pending" ? 0.35 : 0.85,
                    }}
                  />
                </div>

                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[11px]">
                  <span className="at-text-muted">
                    Target: <span className="at-text-support">{row.target}</span>
                  </span>
                  <span className="at-text-muted">
                    Observed:{" "}
                    <span className="font-medium" style={{ color: "var(--text-default)" }}>
                      {row.observed}
                    </span>
                  </span>
                  {row.timeframe && (
                    <span className="at-text-muted">Window: {row.timeframe}</span>
                  )}
                </div>

                {(row.dataSource || row.extractionTool) && (
                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[11px]">
                    {row.dataSource && (
                      <span className="at-text-muted inline-flex items-center gap-1">
                        <Database className="h-3 w-3 shrink-0" />
                        <span>Source:</span>
                        <span className="at-text-support">{row.dataSource}</span>
                      </span>
                    )}
                    {row.extractionTool && (
                      <span className="at-text-muted inline-flex items-center gap-1">
                        <Terminal className="h-3 w-3 shrink-0" />
                        <span>Tool:</span>
                        <code className="at-subtle px-1 py-0.5 text-[10px]">
                          {row.extractionTool}
                        </code>
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
