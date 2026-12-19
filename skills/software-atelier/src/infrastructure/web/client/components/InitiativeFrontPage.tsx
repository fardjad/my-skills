import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  FolderOpen,
  Info,
  Plus,
  RefreshCw,
} from "lucide-react";
import {
  evaluatePhaseCompletion,
  listDriftedArtifactsInPhaseOrder,
  type PhaseId,
} from "../../../../model/index.ts";
import { type ClientSnapshot, reconcileDrift } from "../api.ts";

interface InitiativeFrontPageProps {
  readonly snapshot: ClientSnapshot;
  readonly enabledPhases: readonly PhaseId[];
  readonly onOpenPhase: (phase: PhaseId) => void;
  readonly onOpenImpactReport: () => void;
  readonly onEnablePhase: (phase: PhaseId) => void;
}

export function InitiativeFrontPage({
  snapshot,
  enabledPhases,
  onOpenPhase,
  onOpenImpactReport,
  onEnablePhase,
}: InitiativeFrontPageProps) {
  const playbook = snapshot.playbook;

  const phaseSummaries = playbook.phases.map((pbPhase) => {
    const isEnabled = enabledPhases.includes(pbPhase.id);
    const docs = snapshot.pages.filter((p) => p.phase === pbPhase.id);
    const completion = evaluatePhaseCompletion(pbPhase, {
      phase: pbPhase.id,
      pages: snapshot.pages,
      sources: snapshot.sources,
      decisions: snapshot.decisions,
      glossary: snapshot.glossary,
      diagrams: snapshot.diagrams,
      questions: snapshot.questions,
      plan: snapshot.plan,
      report: snapshot.report,
    });
    return { pbPhase, isEnabled, docs, completion };
  });

  const enabledSummaries = phaseSummaries.filter((p) => p.isEnabled);
  const totalCriteria = enabledSummaries.reduce(
    (sum, p) => sum + p.completion.totalCount,
    0,
  );
  const totalMet = enabledSummaries.reduce(
    (sum, p) => sum + p.completion.metCount,
    0,
  );
  const overallPercent =
    totalCriteria === 0 ? 100 : Math.round((totalMet / totalCriteria) * 100);

  return (
    <div className="space-y-6" data-atelier-component="initiative-front-page">
      <div className="at-surface border p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="at-text-muted mb-1 font-mono text-[11px] uppercase tracking-wider">
              Initiative · {playbook.name}
            </div>
            <h2 className="text-lg font-bold tracking-tight">
              {snapshot.config.title}
            </h2>
            {snapshot.config.goal && (
              <p className="at-text-support mt-1.5 text-sm leading-relaxed">
                {snapshot.config.goal}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenImpactReport}
              className="at-btn-primary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Atelier Impact ({snapshot.impactReport.metCount}/
              {snapshot.impactReport.evaluatedCount})
            </button>
          </div>
        </div>

        <div
          data-atelier-component="cover-page-notice"
          className="at-subtle at-border-subtle mt-4 flex items-start gap-2.5 border px-3.5 py-2.5 text-xs"
        >
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent-text)" }} />
          <p className="at-text-support leading-relaxed">
            <strong style={{ color: "var(--text-default)" }}>Initiative cover page (read-only).</strong>{" "}
            This overview tracks completion across phases automatically. To write or edit content, open a phase below or click any child document in the left sidebar.
          </p>
        </div>

        <div className="at-border-subtle mt-4 border-t pt-4">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold">Initiative Completion</span>
            <span className="font-mono font-bold">
              {totalMet}/{totalCriteria} criteria ({overallPercent}%)
            </span>
          </div>
          <div className="at-subtle h-2 w-full overflow-hidden border">
            <div
              className="h-full transition-all"
              style={{
                width: `${overallPercent}%`,
                backgroundColor:
                  overallPercent === 100
                    ? "var(--positive-text)"
                    : "var(--accent-bg)",
              }}
            />
          </div>
        </div>
      </div>

      {snapshot.drift && snapshot.drift.driftedCount > 0 && (
        <div
          data-atelier-component="initiative-drift-panel"
          className="border p-4 text-xs"
          style={{
            backgroundColor: "var(--warn-subtle)",
            borderColor: "var(--warn-border)",
            color: "var(--warn-text)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Cross-Phase Dependency Drift · {snapshot.drift.driftedCount} of{" "}
                {snapshot.drift.totalCount} artifacts need reconciliation
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void reconcileDrift({ mode: "signal-agent" })}
                className="at-btn-primary inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reconcile All with Agent
              </button>
              <button
                type="button"
                onClick={() => void reconcileDrift({ mode: "mark-synced" })}
                className="at-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold"
              >
                <Check className="h-3.5 w-3.5" />
                Mark All Synced
              </button>
            </div>
          </div>
          <ul className="mt-2.5 space-y-1 text-[11px] opacity-90">
            {listDriftedArtifactsInPhaseOrder(snapshot.drift)
              .slice(0, 6)
              .map((node) => (
                <li key={node.id}>
                  • <span className="font-mono uppercase">[{node.phase}]</span>{" "}
                  <strong>{node.label}</strong> ←{" "}
                  {node.staleReasons.map((r) => r.upstreamLabel).slice(0, 2).join(", ")}
                  {node.staleReasons.length > 2 ? ` +${node.staleReasons.length - 2}` : ""}
                </li>
              ))}
          </ul>
        </div>
      )}

      <div className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider">
          Phases in this Initiative ({enabledSummaries.length} active)
        </h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {phaseSummaries.map(({ pbPhase, isEnabled, docs, completion }) =>
            isEnabled ? (
              <button
                key={pbPhase.id}
                type="button"
                onClick={() => onOpenPhase(pbPhase.id)}
                className="at-surface group flex flex-col justify-between border p-4 text-left transition hover:opacity-90"
              >
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <h4 className="flex items-center gap-1.5 text-sm font-bold">
                      <FolderOpen className="at-text-muted h-4 w-4 shrink-0" />
                      <span>{pbPhase.label}</span>
                    </h4>
                    <ArrowRight className="at-text-muted h-4 w-4 shrink-0 transition group-hover:translate-x-0.5" />
                  </div>
                  <p className="at-text-support text-xs leading-relaxed">
                    {pbPhase.frontPage.goal}
                  </p>
                </div>

                <div className="at-border-subtle mt-3 flex items-center justify-between border-t pt-2.5 text-[11px]">
                  <span className="at-text-muted font-mono">
                    {docs.length} doc{docs.length === 1 ? "" : "s"}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono font-semibold"
                    style={
                      completion.percent === 100 && completion.totalCount > 0
                        ? {
                            backgroundColor: "var(--positive-subtle)",
                            color: "var(--positive-text)",
                          }
                        : undefined
                    }
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    {completion.metCount}/{completion.totalCount} ({completion.percent}%)
                  </span>
                </div>
              </button>
            ) : (
              <button
                key={pbPhase.id}
                type="button"
                onClick={() => onEnablePhase(pbPhase.id)}
                className="at-border at-text-support flex flex-col justify-between border border-dashed p-4 text-left transition hover:opacity-80"
              >
                <div>
                  <div className="mb-1 flex items-center gap-1.5 text-sm font-semibold">
                    <Plus className="h-4 w-4 shrink-0" />
                    <span>Enable {pbPhase.label}</span>
                  </div>
                  <p className="text-xs opacity-80">{pbPhase.frontPage.goal}</p>
                </div>
              </button>
            ),
          )}
        </div>
      </div>

      <details className="at-surface border p-4 text-xs">
        <summary className="cursor-pointer font-semibold select-none">
          Playbook &amp; Plan Compilation Rules ({playbook.name})
        </summary>
        <p className="at-text-support mt-2 leading-relaxed">
          {playbook.planCompiler.strategy}
        </p>
        <ul className="at-text-support mt-2.5 space-y-1">
          {playbook.planCompiler.principles.map((pr) => (
            <li key={pr} className="flex items-start gap-2">
              <span className="at-text-muted">•</span>
              <span>{pr}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
