import type { Decision } from "./decisions.ts";
import type { InitiativeDriftReport } from "./dependencies.ts";
import type { Signal } from "./signals.ts";
import type {
  BuildReport,
  Comment,
  ExecutablePlan,
  PageDocument,
  PhaseId,
  Question,
} from "./workspace.ts";
import { ALL_PHASES } from "./workspace.ts";

export type ImpactVerdict =
  | "validated"
  | "partial"
  | "not-validated"
  | "insufficient-data";

export type MeasureStatus = "met" | "at-risk" | "missed" | "pending";

export interface RecordedImpactMeasure {
  readonly id: string;
  readonly metric: string;
  readonly target: string;
  readonly baseline?: string;
  readonly timeframe?: string;
  readonly dataSource?: string;
  readonly extractionTool?: string;
  readonly observed: string;
  readonly status: MeasureStatus;
  readonly evidence?: string;
  readonly numericValue?: number;
  readonly numericTarget?: number;
  readonly unit?: string;
}

/**
 * Persisted per-initiative document (`.atelier/initiatives/<id>/impact-report.json`),
 * intentionally separate from Playbook DocumentTemplates and Markdown pages.
 */
export interface ImpactReportDocument {
  readonly summary: string;
  readonly overallVerdict?: ImpactVerdict;
  readonly recordedMeasures: readonly RecordedImpactMeasure[];
  readonly updatedAt: string;
}

export interface EvaluatedImpactMeasure extends RecordedImpactMeasure {
  readonly source: "auto-telemetry" | "recorded" | "plan";
}

export interface SignalLatencyPoint {
  readonly id: string;
  readonly createdAt: string;
  readonly pickupMs: number;
  readonly turnaroundMs: number | null;
  readonly status: Signal["status"];
}

export interface PhaseReviewBucket {
  readonly phase: PhaseId;
  readonly comments: number;
  readonly sharePercent: number;
}

export interface InitiativeTelemetry {
  readonly decisionsTotal: number;
  readonly hardDecisionsTotal: number;
  readonly hardDecisionsAccepted: number;
  readonly hardDecisionsPendingOrStale: number;
  readonly cheapDecisionsTotal: number;
  readonly cheapDecisionsAccepted: number;
  readonly staleDecisionsTotal: number;
  readonly humanCommentsTotal: number;
  readonly highLeverageComments: number;
  readonly highLeverageSharePercent: number | null;
  readonly commentsByPhase: readonly PhaseReviewBucket[];
  readonly workspaceSignalsTotal: number;
  readonly completedSignalsTotal: number;
  readonly medianPickupMs: number | null;
  readonly p90PickupMs: number | null;
  readonly medianTurnaroundMs: number | null;
  readonly signalLatencies: readonly SignalLatencyPoint[];
  readonly checksTotal: number;
  readonly checksPassed: number;
  readonly checksFailed: number;
  readonly driftTotal: number;
  readonly driftFresh: number;
  readonly driftStale: number;
  readonly questionsOpen: number;
  readonly questionsAnswered: number;
  readonly pagesTotal: number;
  readonly pagesApproved: number;
}

export interface EvaluatedImpactReport {
  readonly summary: string;
  readonly verdict: ImpactVerdict;
  readonly verdictOverridden: boolean;
  readonly metCount: number;
  readonly evaluatedCount: number;
  readonly totalCount: number;
  readonly measures: readonly EvaluatedImpactMeasure[];
  readonly telemetry: InitiativeTelemetry;
  readonly updatedAt: string;
}

export interface ImpactEvaluationInput {
  readonly pages: readonly PageDocument[];
  readonly decisions: readonly Decision[];
  readonly comments: readonly Comment[];
  readonly signals: readonly Signal[];
  readonly questions: readonly Question[];
  readonly plan: ExecutablePlan | null;
  readonly report: BuildReport | null;
  readonly drift: InitiativeDriftReport;
  readonly stored: ImpactReportDocument | null;
}

function percentile(sorted: readonly number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx] ?? null;
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? null;
  return Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}

function formatDurationMs(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function computeTelemetry(input: ImpactEvaluationInput): InitiativeTelemetry {
  const hardDecisions = input.decisions.filter((d) => d.reversalCost === "hard");
  const cheapDecisions = input.decisions.filter((d) => d.reversalCost === "cheap");
  const hardDecisionsAccepted = hardDecisions.filter((d) => d.status === "accepted").length;
  const hardDecisionsPendingOrStale = hardDecisions.length - hardDecisionsAccepted;
  const cheapDecisionsAccepted = cheapDecisions.filter((d) => d.status === "accepted").length;
  const staleDecisionsTotal = input.decisions.filter((d) => d.status === "stale").length;

  const humanWorkspaceComments = input.comments.filter(
    (c) => c.author === "human" && !c.context?.selfDev,
  );
  const byPhaseCounts = new Map<PhaseId, number>();
  for (const p of ALL_PHASES) byPhaseCounts.set(p, 0);
  for (const c of humanWorkspaceComments) {
    byPhaseCounts.set(c.phase, (byPhaseCounts.get(c.phase) ?? 0) + 1);
  }
  const humanTotal = humanWorkspaceComments.length;
  const commentsByPhase: PhaseReviewBucket[] = ALL_PHASES.map((phase) => {
    const count = byPhaseCounts.get(phase) ?? 0;
    return {
      phase,
      comments: count,
      sharePercent: humanTotal === 0 ? 0 : Math.round((count / humanTotal) * 100),
    };
  });
  const highLeverageComments =
    (byPhaseCounts.get("discuss") ?? 0) +
    (byPhaseCounts.get("model") ?? 0) +
    (byPhaseCounts.get("plan") ?? 0);
  const highLeverageSharePercent =
    humanTotal === 0 ? null : Math.round((highLeverageComments / humanTotal) * 100);

  const wsSignals = input.signals.filter((s) => s.signalTarget === "workspace");
  const completedSignals = wsSignals.filter((s) => s.status === "completed");
  const signalLatencies: SignalLatencyPoint[] = [];
  const pickupValues: number[] = [];
  const turnaroundValues: number[] = [];

  for (const s of wsSignals) {
    if (!s.acknowledgedAt) continue;
    const created = Date.parse(s.createdAt);
    const acked = Date.parse(s.acknowledgedAt);
    if (!Number.isFinite(created) || !Number.isFinite(acked)) continue;
    const pickupMs = Math.max(0, acked - created);
    pickupValues.push(pickupMs);

    let turnaroundMs: number | null = null;
    if (s.completedAt) {
      const done = Date.parse(s.completedAt);
      if (Number.isFinite(done)) {
        turnaroundMs = Math.max(0, done - created);
        turnaroundValues.push(turnaroundMs);
      }
    }
    signalLatencies.push({
      id: s.id,
      createdAt: s.createdAt,
      pickupMs,
      turnaroundMs,
      status: s.status,
    });
  }

  const sortedPickups = [...pickupValues].sort((a, b) => a - b);
  const checkResults = input.report?.checkResults ?? [];
  const checksPassed = checkResults.filter((c) => c.passed).length;

  return {
    decisionsTotal: input.decisions.length,
    hardDecisionsTotal: hardDecisions.length,
    hardDecisionsAccepted,
    hardDecisionsPendingOrStale,
    cheapDecisionsTotal: cheapDecisions.length,
    cheapDecisionsAccepted,
    staleDecisionsTotal,
    humanCommentsTotal: humanTotal,
    highLeverageComments,
    highLeverageSharePercent,
    commentsByPhase,
    workspaceSignalsTotal: wsSignals.length,
    completedSignalsTotal: completedSignals.length,
    medianPickupMs: median(pickupValues),
    p90PickupMs: percentile(sortedPickups, 0.9),
    medianTurnaroundMs: median(turnaroundValues),
    signalLatencies,
    checksTotal: checkResults.length,
    checksPassed,
    checksFailed: checkResults.length - checksPassed,
    driftTotal: input.drift.totalCount,
    driftFresh: input.drift.freshCount,
    driftStale: input.drift.driftedCount,
    questionsOpen: input.questions.filter((q) => q.status === "open").length,
    questionsAnswered: input.questions.filter((q) => q.status === "answered").length,
    pagesTotal: input.pages.length,
    pagesApproved: input.pages.filter((p) => p.status === "approved").length,
  };
}

function buildAutoTelemetryMeasures(
  telemetry: InitiativeTelemetry,
  hasPlan: boolean,
): readonly EvaluatedImpactMeasure[] {
  const auto: EvaluatedImpactMeasure[] = [];

  const hardStatus: MeasureStatus =
    telemetry.hardDecisionsTotal === 0
      ? "pending"
      : telemetry.hardDecisionsPendingOrStale === 0
        ? "met"
        : "missed";
  auto.push({
    id: "auto-hard-doors",
    metric: "One-way doors settled before build",
    baseline: "Buried in chat threads; discovered mid-build",
    target: "0 stale or proposed hard decisions",
    timeframe: "At Plan handoff",
    observed:
      telemetry.hardDecisionsTotal === 0
        ? "No hard decisions recorded yet"
        : `${telemetry.hardDecisionsAccepted} of ${telemetry.hardDecisionsTotal} accepted (${telemetry.hardDecisionsPendingOrStale} open/stale)`,
    status: hardStatus,
    numericValue: telemetry.hardDecisionsAccepted,
    numericTarget: Math.max(1, telemetry.hardDecisionsTotal),
    unit: "decisions",
    evidence: "Live from decisions.json",
    source: "auto-telemetry",
  });

  const leverageStatus: MeasureStatus =
    telemetry.highLeverageSharePercent === null
      ? "pending"
      : telemetry.highLeverageSharePercent >= 70
        ? "met"
        : telemetry.highLeverageSharePercent >= 40
          ? "at-risk"
          : "missed";
  auto.push({
    id: "auto-review-leverage",
    metric: "Upstream design critique (Discuss, Model & Plan)",
    baseline: "Late code-diff review after implementation",
    target: "At least 70% of comments in Discuss, Model, or Plan",
    timeframe: "Across initiative",
    observed:
      telemetry.highLeverageSharePercent === null
        ? "No workspace comments yet"
        : `${telemetry.highLeverageSharePercent}% (${telemetry.highLeverageComments} of ${telemetry.humanCommentsTotal} comments)`,
    status: leverageStatus,
    numericValue: telemetry.highLeverageSharePercent ?? 0,
    numericTarget: 70,
    unit: "%",
    evidence: "Live from human comments in comments.json",
    source: "auto-telemetry",
  });

  const latencyStatus: MeasureStatus =
    telemetry.medianPickupMs === null
      ? "pending"
      : telemetry.medianPickupMs < 5000
        ? "met"
        : telemetry.medianPickupMs < 15000
          ? "at-risk"
          : "missed";
  auto.push({
    id: "auto-signal-latency",
    metric: "Feedback loop pickup speed",
    baseline: "Manual copy/paste excerpts into chat",
    target: "Median under 5.0 s",
    timeframe: "Continuous",
    observed:
      telemetry.medianPickupMs === null
        ? "No acknowledged signals yet"
        : `${formatDurationMs(telemetry.medianPickupMs)} median across ${telemetry.signalLatencies.length} signals`,
    status: latencyStatus,
    numericValue: telemetry.medianPickupMs ?? 0,
    numericTarget: 5000,
    unit: "ms",
    evidence: "Live from signal createdAt -> acknowledgedAt",
    source: "auto-telemetry",
  });

  const syncStatus: MeasureStatus =
    telemetry.driftTotal === 0
      ? "pending"
      : telemetry.driftStale === 0
        ? "met"
        : telemetry.driftStale <= 2
          ? "at-risk"
          : "missed";
  auto.push({
    id: "auto-artifact-sync",
    metric: "Cross-phase document consistency",
    baseline: "Silent downstream drift across markdown docs",
    target: "0 drifted artifacts across initiative",
    timeframe: "Continuous",
    observed:
      telemetry.driftTotal === 0
        ? "No tracked artifacts"
        : `${telemetry.driftFresh} of ${telemetry.driftTotal} fresh (${telemetry.driftStale} drifted)`,
    status: syncStatus,
    numericValue: telemetry.driftFresh,
    numericTarget: Math.max(1, telemetry.driftTotal),
    unit: "artifacts",
    evidence: "Live from dependency graph (dependencies.json)",
    source: "auto-telemetry",
  });

  if (hasPlan && telemetry.checksTotal > 0) {
    auto.push({
      id: "auto-build-checks",
      metric: "Deterministic post-build verification checks",
      target: "100% of plan verification checks passing",
      observed: `${telemetry.checksPassed} of ${telemetry.checksTotal} checks passing`,
      status: telemetry.checksFailed === 0 ? "met" : "missed",
      numericValue: telemetry.checksPassed,
      numericTarget: telemetry.checksTotal,
      unit: "checks",
      evidence: "Live from report.json",
      source: "auto-telemetry",
    });
  }

  return auto;
}

function matchAutoMetric(
  planMetric: string,
  autoMeasures: readonly EvaluatedImpactMeasure[],
): EvaluatedImpactMeasure | undefined {
  const lower = planMetric.toLowerCase();
  if (lower.includes("rework") || lower.includes("one-way") || lower.includes("hard decision")) {
    return autoMeasures.find((m) => m.id === "auto-hard-doors");
  }
  if (lower.includes("leverage") || lower.includes("comment")) {
    return autoMeasures.find((m) => m.id === "auto-review-leverage");
  }
  if (lower.includes("latency") || lower.includes("pickup") || lower.includes("friction")) {
    return autoMeasures.find((m) => m.id === "auto-signal-latency");
  }
  if (lower.includes("drift") && lower.includes("phase")) {
    return autoMeasures.find((m) => m.id === "auto-artifact-sync");
  }
  return undefined;
}

function deriveVerdict(measures: readonly EvaluatedImpactMeasure[]): ImpactVerdict {
  const evaluated = measures.filter((m) => m.status !== "pending");
  if (evaluated.length === 0) return "insufficient-data";
  const met = evaluated.filter((m) => m.status === "met").length;
  const ratio = met / evaluated.length;
  if (ratio >= 0.85) return "validated";
  if (ratio >= 0.4) return "partial";
  return "not-validated";
}

/**
 * Pure domain evaluator combining live workspace telemetry, ExecutablePlan measures,
 * and manually recorded post-ship outcomes into a single per-initiative Atelier Impact report.
 */
export function evaluateImpactReport(input: ImpactEvaluationInput): EvaluatedImpactReport {
  const telemetry = computeTelemetry(input);
  const autoMeasures = buildAutoTelemetryMeasures(telemetry, Boolean(input.plan));
  const recordedById = new Map<string, RecordedImpactMeasure>();
  for (const r of input.stored?.recordedMeasures ?? []) {
    recordedById.set(r.id, r);
  }

  const merged: EvaluatedImpactMeasure[] = [];
  const usedAutoIds = new Set<string>();
  const usedRecordedIds = new Set<string>();

  for (const pm of input.plan?.measures ?? []) {
    const rec = recordedById.get(pm.id);
    if (rec) {
      usedRecordedIds.add(rec.id);
      merged.push({ ...rec, source: "recorded" });
      const matchedAuto = matchAutoMetric(pm.metric, autoMeasures);
      if (matchedAuto) usedAutoIds.add(matchedAuto.id);
      continue;
    }

    const matchedAuto = matchAutoMetric(pm.metric, autoMeasures);
    if (matchedAuto) {
      usedAutoIds.add(matchedAuto.id);
      merged.push({
        ...matchedAuto,
        id: pm.id,
        metric: pm.metric,
        target: pm.target,
        timeframe: pm.timeframe,
        ...(pm.dataSource ? { dataSource: pm.dataSource } : {}),
        ...(pm.extractionTool ? { extractionTool: pm.extractionTool } : {}),
      });
      continue;
    }

    merged.push({
      id: pm.id,
      metric: pm.metric,
      target: pm.target,
      timeframe: pm.timeframe,
      ...(pm.dataSource ? { dataSource: pm.dataSource } : {}),
      ...(pm.extractionTool ? { extractionTool: pm.extractionTool } : {}),
      observed: "Not yet recorded",
      status: "pending",
      source: "plan",
    });
  }

  for (const am of autoMeasures) {
    if (usedAutoIds.has(am.id)) continue;
    const rec = recordedById.get(am.id);
    if (rec) {
      usedRecordedIds.add(rec.id);
      merged.push({ ...rec, source: "recorded" });
    } else {
      merged.push(am);
    }
  }

  for (const rec of input.stored?.recordedMeasures ?? []) {
    if (!usedRecordedIds.has(rec.id)) {
      merged.push({ ...rec, source: "recorded" });
    }
  }

  const evaluated = merged.filter((m) => m.status !== "pending");
  const metCount = evaluated.filter((m) => m.status === "met").length;
  const verdict = input.stored?.overallVerdict ?? deriveVerdict(merged);

  return {
    summary: input.stored?.summary ?? "",
    verdict,
    verdictOverridden: Boolean(input.stored?.overallVerdict),
    metCount,
    evaluatedCount: evaluated.length,
    totalCount: merged.length,
    measures: merged,
    telemetry,
    updatedAt: input.stored?.updatedAt ?? new Date(0).toISOString(),
  };
}
