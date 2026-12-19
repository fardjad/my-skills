import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  ClipboardList,
  FileText,
  GitBranch,
  HelpCircle,
  Inbox,
  Info,
  Plus,
  Scale,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import {
  type DocumentType,
  evaluatePhaseCompletion,
  PHASE_CATALOG,
  type PhaseId,
  resolveDocumentTemplate,
} from "../../../../model/index.ts";
import {
  type ClientSnapshot,
  createPageFromTemplate,
  deletePage,
  emitSignal,
  scaffoldTemplates,
} from "../api.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import type { PhaseViewTarget } from "./PhaseOutline.tsx";

interface PhaseFrontPageProps {
  readonly snapshot: ClientSnapshot;
  readonly activePhase: PhaseId;
  readonly onSelectView: (target: PhaseViewTarget) => void;
}

export function PhaseFrontPage({
  snapshot,
  activePhase,
  onSelectView,
}: PhaseFrontPageProps) {
  const playbook = snapshot.playbook;
  const playbookPhase =
    playbook.phases.find((p) => p.id === activePhase) ?? playbook.phases[0]!;
  const meta = PHASE_CATALOG[activePhase];
  const phasePages = snapshot.pages.filter((p) => p.phase === activePhase);
  const phaseDiagrams = snapshot.diagrams.filter((d) => d.phase === activePhase);
  const phaseQuestions = snapshot.questions.filter((q) => q.phase === activePhase);
  const openQuestions = phaseQuestions.filter((q) => q.status === "open").length;
  const staleDecisions = snapshot.decisions.filter((d) => d.status === "stale").length;

  const phaseTemplates = snapshot.templates.filter((t) => t.defaultPhase === activePhase);
  const defaultDocType: DocumentType =
    phaseTemplates[0]?.id ?? snapshot.templates[0]?.id ?? "note";

  const completion = evaluatePhaseCompletion(playbookPhase, {
    phase: activePhase,
    pages: snapshot.pages,
    sources: snapshot.sources,
    decisions: snapshot.decisions,
    glossary: snapshot.glossary,
    diagrams: snapshot.diagrams,
    questions: snapshot.questions,
    plan: snapshot.plan,
    report: snapshot.report,
  });

  const [newDocOpen, setNewDocOpen] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState("");
  const [newDocType, setNewDocType] = useState<DocumentType>(defaultDocType);
  const [compiling, setCompiling] = useState(false);
  const [confirmDeletePage, setConfirmDeletePage] = useState<{
    readonly slug: string;
    readonly title: string;
  } | null>(null);

  const createDocumentInPhase = async () => {
    const title = newDocTitle.trim();
    const created = await createPageFromTemplate({
      templateId: newDocType,
      phase: activePhase,
      ...(title ? { title } : {}),
    });
    setNewDocTitle("");
    setNewDocOpen(false);
    onSelectView({ kind: "page", slug: created.slug });
  };

  const compilePlanSignal = async () => {
    setCompiling(true);
    try {
      await emitSignal({
        mode: "single",
        signalTarget: "workspace",
        items: [
          {
            action: "update-downstream",
            phase: "plan",
            target: { kind: "page", id: "plan", label: playbook.name },
            message: `Compile the Executable Plan using Playbook "${playbook.name}": ${playbook.planCompiler.strategy}`,
            metadata: {
              playbookId: playbook.id,
              requiredTemplateIds: playbook.planCompiler.requiredTemplateIds,
              outputTemplateId: playbook.planCompiler.outputTemplateId,
            },
          },
        ],
      });
    } finally {
      setCompiling(false);
    }
  };

  return (
    <div className="space-y-6" data-atelier-component="phase-front-page">
      {/* Playbook Phase Front Page Hero */}
      <div className="at-surface border p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="at-text-muted mb-1 font-mono text-[11px] uppercase tracking-wider">
              Phase Cover Page · Read-only
            </div>
            <h2 className="text-lg font-bold tracking-tight">
              {playbookPhase.label}
            </h2>
            <p className="at-text-support mt-1 text-sm leading-relaxed">
              {playbookPhase.frontPage.goal}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {phasePages.length === 0 && (
              <button
                type="button"
                onClick={() => void scaffoldTemplates(activePhase)}
                className="at-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Scaffold Defaults
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setNewDocType(defaultDocType);
                setNewDocOpen((v) => !v);
              }}
              className="at-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              New Document
            </button>
          </div>
        </div>

        <div
          data-atelier-component="cover-page-notice"
          className="at-subtle at-border-subtle mt-4 flex items-start gap-2.5 border px-3.5 py-2.5 text-xs"
        >
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent-text)" }} />
          <p className="at-text-support leading-relaxed">
            <strong style={{ color: "var(--text-default)" }}>This cover page is not editable</strong> — it is generated from your Playbook to summarize this phase. To edit or add content, click any child document below (or in the sidebar) and press <strong>Edit</strong>, highlight text to comment, or click <strong>+ New Document</strong>.
          </p>
        </div>

        {newDocOpen && (
          <div className="at-subtle mt-4 flex flex-wrap items-center gap-2 border p-3">
            <select
              value={newDocType}
              onChange={(e) => setNewDocType(e.target.value as DocumentType)}
              className="at-input px-2 py-1.5 text-xs font-medium"
            >
              {snapshot.templates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.label} ({tpl.id}){tpl.source === "custom" ? " ★" : ""}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newDocTitle}
              onChange={(e) => setNewDocTitle(e.target.value)}
              placeholder={`Title (defaults to "${resolveDocumentTemplate(newDocType, snapshot.templates).defaultTitle}")…`}
              className="at-input min-w-48 flex-1 px-2.5 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => void createDocumentInPhase()}
              className="at-btn-primary px-3 py-1.5 text-xs font-semibold"
            >
              Create &amp; Open
            </button>
          </div>
        )}
      </div>

      {/* Documents Under This Phase */}
      <div className="space-y-3">
        <h3 className="at-text-muted text-xs font-semibold uppercase tracking-wider">
          Documents ({phasePages.length})
        </h3>

        {phasePages.length === 0 ? (
          <div className="at-surface at-text-support border border-dashed p-5 text-xs">
            No documents in this phase yet. Click <strong>Scaffold Defaults</strong> or{" "}
            <strong>New Document</strong> to start.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {phasePages.map((page) => {
              const openComments = snapshot.comments.filter(
                (c) =>
                  c.status !== "resolved" &&
                  (c.target.id === page.slug ||
                    c.target.id.startsWith(`${page.slug}#`) ||
                    c.target.textSelection?.pageSlug === page.slug),
              ).length;

              return (
                <div
                  key={page.slug}
                  className="at-surface group relative flex flex-col justify-between border p-4 text-left transition"
                  data-atelier-component="phase-doc-summary"
                >
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] uppercase">
                        <span className="at-subtle border px-1.5 py-0.5">
                          {resolveDocumentTemplate(page.docType, snapshot.templates).label}
                        </span>
                        <span
                          className="border px-1.5 py-0.5 font-semibold"
                          style={
                            page.status === "approved"
                              ? {
                                  backgroundColor: "var(--positive-subtle)",
                                  color: "var(--positive-text)",
                                }
                              : page.status === "stale"
                                ? {
                                    backgroundColor: "var(--warn-subtle)",
                                    borderColor: "var(--warn-border)",
                                    color: "var(--warn-text)",
                                  }
                                : undefined
                          }
                        >
                          {page.status}
                        </span>
                        {openComments > 0 && (
                          <span
                            className="border px-1.5 py-0.5 font-semibold"
                            style={{
                              backgroundColor: "var(--accent-subtle)",
                              borderColor: "var(--accent-bg)",
                              color: "var(--accent-text)",
                            }}
                          >
                            {openComments} comment{openComments === 1 ? "" : "s"}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        title={`Delete "${page.title}"`}
                        onClick={() =>
                          setConfirmDeletePage({ slug: page.slug, title: page.title })
                        }
                        className="at-text-muted p-1 opacity-0 transition hover:opacity-100 group-hover:opacity-70"
                        aria-label={`Delete ${page.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectView({ kind: "page", slug: page.slug })}
                      className="flex w-full items-start justify-between gap-2 text-left"
                    >
                      <h4 className="flex items-center gap-1.5 text-sm font-bold group-hover:underline">
                        <FileText className="at-text-muted h-4 w-4 shrink-0" />
                        <span>{page.title}</span>
                      </h4>
                      <ArrowRight className="at-text-muted h-4 w-4 shrink-0 transition group-hover:translate-x-0.5" />
                    </button>

                    {page.summary && (
                      <p className="at-text-support mt-1 text-xs leading-relaxed">
                        {page.summary}
                      </p>
                    )}

                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmDeletePage)}
        title={`Delete "${confirmDeletePage?.title ?? ""}"?`}
        description="This permanently removes the document file from this initiative. This action cannot be undone."
        confirmLabel="Delete Document"
        onCancel={() => setConfirmDeletePage(null)}
        onConfirm={() => {
          const slug = confirmDeletePage?.slug;
          setConfirmDeletePage(null);
          if (slug) void deletePage(slug);
        }}
      />

      {/* Structured Artifacts Under This Phase */}
      <div className="space-y-3">
        <h3 className="at-text-muted text-xs font-semibold uppercase tracking-wider">
          Artifacts
        </h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {activePhase === "discover" && (
            <button
              type="button"
              onClick={() => onSelectView({ kind: "artifact", section: "sources" })}
              className="at-surface group flex items-start justify-between gap-3 border p-4 text-left transition hover:opacity-90"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Inbox className="at-text-muted h-4 w-4" />
                  <span>Discovery Input &amp; Sources</span>
                </div>
                <p className="at-text-support mt-1 text-xs">
                  {snapshot.sources.length === 0
                    ? "Drop notes, URLs, images, or files for the agent to ingest."
                    : `${snapshot.sources.length} source${snapshot.sources.length === 1 ? "" : "s"} captured. Latest: ${snapshot.sources[snapshot.sources.length - 1]?.title}`}
                </p>
              </div>
              <ArrowRight className="at-text-muted h-4 w-4 shrink-0 transition group-hover:translate-x-0.5" />
            </button>
          )}

          {activePhase === "discuss" && (
            <button
              type="button"
              onClick={() => onSelectView({ kind: "artifact", section: "decisions" })}
              className="at-surface group flex items-start justify-between gap-3 border p-4 text-left transition hover:opacity-90"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Scale className="at-text-muted h-4 w-4" />
                  <span>Living Decisions</span>
                  {staleDecisions > 0 && (
                    <span
                      className="inline-flex items-center gap-1 border px-1.5 py-0.5 text-[10px]"
                      style={{
                        backgroundColor: "var(--warn-subtle)",
                        borderColor: "var(--warn-border)",
                        color: "var(--warn-text)",
                      }}
                    >
                      <AlertTriangle className="h-3 w-3" />
                      {staleDecisions} stale
                    </span>
                  )}
                </div>
                <p className="at-text-support mt-1 text-xs">
                  {snapshot.decisions.length === 0
                    ? "No structured verdicts recorded yet."
                    : `${snapshot.decisions.length} decision${snapshot.decisions.length === 1 ? "" : "s"} tracked with dependency staleness.`}
                </p>
              </div>
              <ArrowRight className="at-text-muted h-4 w-4 shrink-0 transition group-hover:translate-x-0.5" />
            </button>
          )}

          {activePhase === "model" && (
            <>
              <button
                type="button"
                onClick={() => onSelectView({ kind: "artifact", section: "diagrams" })}
                className="at-surface group flex items-start justify-between gap-3 border p-4 text-left transition hover:opacity-90"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <GitBranch className="at-text-muted h-4 w-4" />
                    <span>Interactive Diagrams</span>
                  </div>
                  <p className="at-text-support mt-1 text-xs">
                    {phaseDiagrams.length === 0
                      ? "No diagrams yet."
                      : `${phaseDiagrams.length} diagram${phaseDiagrams.length === 1 ? "" : "s"}: ${phaseDiagrams.map((d) => d.title).join(", ")}`}
                  </p>
                </div>
                <ArrowRight className="at-text-muted h-4 w-4 shrink-0 transition group-hover:translate-x-0.5" />
              </button>

              <button
                type="button"
                onClick={() => onSelectView({ kind: "artifact", section: "glossary" })}
                className="at-surface group flex items-start justify-between gap-3 border p-4 text-left transition hover:opacity-90"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <BookOpen className="at-text-muted h-4 w-4" />
                    <span>Living Glossary</span>
                  </div>
                  <p className="at-text-support mt-1 text-xs">
                    {snapshot.glossary.length === 0
                      ? "No domain terms defined yet."
                      : `${snapshot.glossary.length} term${snapshot.glossary.length === 1 ? "" : "s"} across bounded contexts.`}
                  </p>
                </div>
                <ArrowRight className="at-text-muted h-4 w-4 shrink-0 transition group-hover:translate-x-0.5" />
              </button>
            </>
          )}

          {activePhase === "plan" && (
            <button
              type="button"
              onClick={() => onSelectView({ kind: "artifact", section: "plan" })}
              className="at-surface group flex items-start justify-between gap-3 border p-4 text-left transition hover:opacity-90"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <ClipboardList className="at-text-muted h-4 w-4" />
                  <span>Executable Plan Spec</span>
                </div>
                <p className="at-text-support mt-1 text-xs">
                  {snapshot.plan
                    ? `${snapshot.plan.title} · ${snapshot.plan.invariants.length} invariants · ${snapshot.plan.steps.length} steps · ${snapshot.plan.checks.length} checks`
                    : "Structured plan not saved yet (created via atelier save-plan)."}
                </p>
              </div>
              <ArrowRight className="at-text-muted h-4 w-4 shrink-0 transition group-hover:translate-x-0.5" />
            </button>
          )}

          {activePhase === "report" && (
            <button
              type="button"
              onClick={() => onSelectView({ kind: "artifact", section: "report" })}
              className="at-surface group flex items-start justify-between gap-3 border p-4 text-left transition hover:opacity-90"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <CheckCircle2 className="at-text-muted h-4 w-4" />
                  <span>Post-Build Report</span>
                </div>
                <p className="at-text-support mt-1 text-xs">
                  {snapshot.report
                    ? `Status: ${snapshot.report.status} — ${snapshot.report.summary}`
                    : "Awaiting implementing agent submission via atelier submit-report."}
                </p>
              </div>
              <ArrowRight className="at-text-muted h-4 w-4 shrink-0 transition group-hover:translate-x-0.5" />
            </button>
          )}

          {openQuestions > 0 && (
            <button
              type="button"
              onClick={() => onSelectView({ kind: "artifact", section: "questions" })}
              className="at-surface group flex items-start justify-between gap-3 border p-4 text-left transition hover:opacity-90"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <HelpCircle className="at-text-muted h-4 w-4" />
                  <span>Open Questions</span>
                </div>
                <p className="at-text-support mt-1 text-xs">
                  {openQuestions} open question{openQuestions === 1 ? "" : "s"} awaiting your decision.
                </p>
              </div>
              <ArrowRight className="at-text-muted h-4 w-4 shrink-0 transition group-hover:translate-x-0.5" />
            </button>
          )}
        </div>
      </div>

      {/* Measured Phase Completion Criteria (defined in Playbook) */}
      <div
        className="at-surface border p-5"
        data-atelier-component="phase-completion-criteria"
      >
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="at-text-muted text-xs font-semibold uppercase tracking-wider">
            Completion Criteria
          </h3>
          <span className="font-mono text-xs font-bold">
            {completion.metCount}/{completion.totalCount} ({completion.percent}%)
          </span>
        </div>

        <div className="at-subtle mb-4 h-2 w-full overflow-hidden border">
          <div
            className="h-full transition-all"
            style={{
              width: `${completion.percent}%`,
              backgroundColor:
                completion.percent === 100 ? "var(--positive-text)" : "var(--accent-bg)",
            }}
          />
        </div>

        <ul className="space-y-2">
          {completion.criteria.map((c) => (
            <li
              key={c.id}
              className="at-subtle flex items-start justify-between gap-3 border px-3 py-2 text-xs"
            >
              <div className="flex min-w-0 items-start gap-2">
                {c.met ? (
                  <CheckCircle2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    style={{ color: "var(--positive-text)" }}
                  />
                ) : (
                  <Circle className="at-text-muted mt-0.5 h-3.5 w-3.5 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className={c.met ? "font-semibold" : "at-text-support font-medium"}>
                    {c.label}
                  </div>
                  {c.description && (
                    <div className="at-text-muted mt-0.5 text-[11px]">{c.description}</div>
                  )}
                </div>
              </div>
              <span
                className="shrink-0 border px-1.5 py-0.5 font-mono text-[10px]"
                style={
                  c.met
                    ? {
                        backgroundColor: "var(--positive-subtle)",
                        color: "var(--positive-text)",
                      }
                    : undefined
                }
              >
                {c.detail}
              </span>
            </li>
          ))}
        </ul>

        {activePhase === "plan" && (
          <div className="at-border-subtle mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <div className="min-w-0 flex-1 text-xs">
              <div className="font-semibold">Playbook Plan Compiler</div>
              <p className="at-text-support mt-0.5">{playbook.planCompiler.strategy}</p>
            </div>
            <button
              type="button"
              disabled={compiling}
              onClick={() => void compilePlanSignal()}
              className="at-btn-primary inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Compile Executable Plan
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
