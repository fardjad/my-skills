import {
  AlertTriangle,
  Check,
  Compass,
  Loader2,
  MessageSquarePlus,
  Pencil,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import type {
  ArtifactDriftNode,
  Comment,
  CommentTarget,
  Diagram,
  DocumentStatus,
  DocumentTemplate,
  PageDocument,
  Signal,
  TemplateBlockKind,
} from "../../../../model/index.ts";
import { deletePage, emitSignal, reconcileDrift, savePage } from "../api.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { MarkdownViewer } from "./MarkdownViewer.tsx";

interface DocumentCardProps {
  readonly page: PageDocument;
  readonly template: DocumentTemplate;
  readonly comments: readonly Comment[];
  readonly diagrams?: readonly Diagram[];
  readonly driftNode?: ArtifactDriftNode;
  readonly activeSignals?: readonly Signal[];
  readonly onSelectTarget: (target: CommentTarget) => void;
  readonly onFocusComment?: (commentId: string) => void;
  readonly onNavigatePage?: (slug: string) => void;
  readonly onDeleted?: () => void;
  readonly renderEmbeddedBlock?: (block: TemplateBlockKind) => ReactNode;
}

interface ParsedSectionBlock {
  readonly key: string;
  readonly headingId?: string;
  readonly heading?: string;
  readonly headingLevel?: number;
  readonly lines: string[];
}

function parseMarkdownSections(page: PageDocument): readonly ParsedSectionBlock[] {
  const lines = page.body.split("\n");
  const blocks: ParsedSectionBlock[] = [];

  let current: {
    key: string;
    headingId?: string;
    heading?: string;
    headingLevel?: number;
    lines: string[];
  } = {
    key: `${page.slug}-intro`,
    lines: [],
  };
  let headingIndex = 0;
  let inCodeFence = false;

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inCodeFence = !inCodeFence;
      current.lines.push(line);
      continue;
    }
    const h = !inCodeFence ? line.match(/^(#{1,3})\s+(.+)$/) : null;
    if (h?.[1] && h[2]) {
      if (current.heading || current.lines.some((l) => l.trim().length > 0)) {
        blocks.push(current);
      }
      const title = h[2].trim();
      const headingId = `${page.slug}-h-${headingIndex}`;
      headingIndex += 1;
      current = {
        key: headingId,
        headingId,
        heading: title,
        headingLevel: h[1].length,
        lines: [],
      };
    } else {
      current.lines.push(line);
    }
  }
  if (current.heading || current.lines.some((l) => l.trim().length > 0)) {
    blocks.push(current);
  }
  return blocks;
}

function renderMarkdownSections(
  page: PageDocument,
  blocks: readonly ParsedSectionBlock[],
  comments: readonly Comment[],
  diagrams: readonly Diagram[],
  sectionCommentsEnabled: boolean,
  onSelectTarget: (target: CommentTarget) => void,
  onFocusComment?: (commentId: string) => void,
  onNavigatePage?: (slug: string) => void,
) {
  const tocItems = blocks.filter(
    (b): b is ParsedSectionBlock & { readonly headingId: string; readonly heading: string } =>
      Boolean(b.headingId && b.heading),
  );
  const minHeadingLevel = tocItems.reduce(
    (min, item) => Math.min(min, item.headingLevel ?? 2),
    3,
  );

  return (
    <div className="space-y-5">
      {tocItems.length >= 2 && (
        <nav
          aria-label="Table of contents"
          data-atelier-component="page-toc"
          className="at-subtle at-border-subtle border px-3.5 py-2.5 text-xs"
        >
          <div className="at-text-muted mb-2 font-mono text-[10px] font-semibold tracking-wider uppercase">
            On this page
          </div>
          <ul className="space-y-1">
            {tocItems.map((item) => {
              const label = item.heading.replace(/[`*_~]/g, "");
              const depth = Math.max(0, (item.headingLevel ?? 2) - minHeadingLevel);
              return (
                <li
                  key={item.headingId}
                  style={
                    depth > 0
                      ? {
                          marginLeft: `${depth * 14}px`,
                          paddingLeft: "10px",
                          borderLeft: "1px solid var(--border-default)",
                        }
                      : undefined
                  }
                >
                  <button
                    type="button"
                    onClick={() => {
                      document
                        .getElementById(item.headingId)
                        ?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className={`block w-full text-left leading-snug hover:underline ${
                      depth === 0
                        ? "font-medium"
                        : "at-text-support text-[11px]"
                    }`}
                  >
                    {label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      {blocks.map((block, blockIdx) => {
        const bodyMarkdown = block.lines.join("\n").trim();
        const level = block.headingLevel ?? minHeadingLevel;
        const depth = block.heading ? Math.max(0, level - minHeadingLevel) : 0;
        const isMajorSection = Boolean(block.heading && depth === 0 && blockIdx > 0);
        const headingSize =
          level === 1
            ? "text-lg font-bold"
            : depth === 0
              ? "text-[17px] font-bold"
              : "text-[15px] font-semibold";

        return (
          <div
            key={block.key}
            id={block.headingId}
            className={`group scroll-mt-20 ${
              isMajorSection ? "at-border-subtle border-t pt-6" : depth > 0 ? "pt-2" : ""
            }`}
          >
            {block.heading && (() => {
              const sectionOpenComments = comments.filter(
                (c) =>
                  c.status !== "resolved" &&
                  (c.target.id === `${page.slug}#${block.heading}` ||
                    (c.target.textSelection?.pageSlug === page.slug &&
                      c.target.textSelection.heading === block.heading)),
              );
              return (
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <h4 className={`${headingSize} tracking-tight`}>
                    <MarkdownViewer content={block.heading} inline />
                  </h4>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {sectionOpenComments.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const first = sectionOpenComments[0];
                          if (first) onFocusComment?.(first.id);
                        }}
                        className="border px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                        style={{
                          backgroundColor: "var(--warn-subtle)",
                          borderColor: "var(--warn-border)",
                          color: "var(--warn-text)",
                        }}
                      >
                        {sectionOpenComments.length} comment
                        {sectionOpenComments.length === 1 ? "" : "s"}
                      </button>
                    )}
                    {sectionCommentsEnabled && (
                      <button
                        type="button"
                        onClick={() =>
                          onSelectTarget({
                            kind: "section",
                            id: `${page.slug}#${block.heading}`,
                            label: `${page.title} → ${block.heading}`,
                          })
                        }
                        className="at-btn-secondary inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] opacity-0 transition group-hover:opacity-100"
                      >
                        <MessageSquarePlus className="h-3 w-3" />
                        Comment section
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
            {bodyMarkdown && (
              <MarkdownViewer
                content={bodyMarkdown}
                diagrams={diagrams}
                comments={comments}
                onSelectTarget={onSelectTarget}
                {...(onNavigatePage ? { onNavigatePage } : {})}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function DocumentCard({
  page,
  template,
  comments,
  diagrams = [],
  driftNode,
  activeSignals = [],
  onSelectTarget,
  onFocusComment,
  onNavigatePage,
  onDeleted,
  renderEmbeddedBlock,
}: DocumentCardProps) {
  const [editing, setEditing] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [title, setTitle] = useState(page.title);
  const [summary, setSummary] = useState(page.summary);
  const [body, setBody] = useState(page.body);
  const [saving, setSaving] = useState(false);
  const [runningActionId, setRunningActionId] = useState<string | null>(null);

  const pageOpenComments = comments.filter(
    (c) =>
      c.status !== "resolved" &&
      (c.target.id === page.slug ||
        c.target.id.startsWith(`${page.slug}#`) ||
        c.target.textSelection?.pageSlug === page.slug),
  );
  const openCommentCount = pageOpenComments.length;

  const statusOptions = template.capabilities.statusTransitions;
  const effectiveGuidance = page.guidance ?? template.guidance;

  const handleSave = async () => {
    if (!title.trim()) return;
    setSaving(true);
    try {
      await savePage({
        slug: page.slug,
        phase: page.phase,
        docType: page.docType,
        status: page.status === "seed" ? "draft" : page.status,
        order: page.order,
        title: title.trim(),
        summary: summary.trim(),
        ...(effectiveGuidance ? { guidance: effectiveGuidance } : {}),
        body,
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (nextStatus: DocumentStatus) => {
    setSaving(true);
    try {
      await savePage({
        slug: page.slug,
        phase: page.phase,
        docType: page.docType,
        status: nextStatus,
        order: page.order,
        title: page.title,
        summary: page.summary,
        ...(effectiveGuidance ? { guidance: effectiveGuidance } : {}),
        body: page.body,
      });
    } finally {
      setSaving(false);
    }
  };

  const runTemplateAction = async (action: DocumentTemplate["actions"][number]) => {
    setRunningActionId(action.id);
    try {
      await emitSignal({
        mode: "single",
        signalTarget: "workspace",
        items: [
          {
            action: action.signalAction,
            phase: page.phase,
            target: { kind: "page", id: page.slug, label: page.title },
            message: action.prompt,
            metadata: { templateId: template.id, templateActionId: action.id },
          },
        ],
      });
    } finally {
      setRunningActionId(null);
    }
  };

  return (
    <div className="space-y-6" data-atelier-component="template-document-view">
      <article
        id={`page-${page.slug}`}
        className="at-surface scroll-mt-20 border p-6 lg:p-8"
        data-atelier-component="page-card"
      >
        <div className="at-border-subtle mb-4 space-y-3 border-b pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="at-text-muted font-mono text-[10px] uppercase">
                {template.label}
              </span>
              <select
                aria-label={`Status for ${page.title}`}
                disabled={saving}
                value={page.status}
                onChange={(e) => void handleStatusChange(e.target.value as DocumentStatus)}
                className="at-input px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase"
              >
                {statusOptions.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              {openCommentCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const first = pageOpenComments[0];
                    if (first) onFocusComment?.(first.id);
                  }}
                  className="border px-1.5 py-0.5 font-mono text-[10px] font-semibold hover:opacity-80"
                  style={{
                    backgroundColor: "var(--warn-subtle)",
                    borderColor: "var(--warn-border)",
                    color: "var(--warn-text)",
                  }}
                >
                  {openCommentCount} open
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
            {template.actions.map((act) => {
              const activeForAction = activeSignals.find((s) =>
                s.items.some(
                  (it) =>
                    it.metadata?.templateActionId === act.id &&
                    it.target?.id === page.slug,
                ),
              );
              const busy = runningActionId === act.id || Boolean(activeForAction);
              return (
                <button
                  key={act.id}
                  type="button"
                  title={act.description ?? act.prompt}
                  disabled={busy}
                  onClick={() => void runTemplateAction(act)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold disabled:opacity-60 ${
                    act.style === "primary" ? "at-btn-primary" : "at-btn-secondary"
                  }`}
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {activeForAction
                    ? activeForAction.status === "acknowledged"
                      ? `${act.label} (working…)`
                      : `${act.label} (waiting…)`
                    : act.label}
                </button>
              );
            })}
            {template.capabilities.editableMarkdown && !editing && (
              <button
                type="button"
                onClick={() => {
                  setTitle(page.title);
                  setSummary(page.summary);
                  setBody(page.body);
                  setEditing(true);
                }}
                className="at-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onSelectTarget({ kind: "page", id: page.slug, label: page.title })
              }
              className="at-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Comment
            </button>
            <button
              type="button"
              title={`Delete "${page.title}"`}
              onClick={() => setConfirmDeleteOpen(true)}
              className="at-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold"
              aria-label={`Delete ${page.title}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
            </div>
          </div>

          <div>
            <h3 className="text-xl font-bold tracking-tight">{page.title}</h3>
            {page.summary && (
              <p className="at-text-support mt-1.5 text-sm leading-relaxed">{page.summary}</p>
            )}
          </div>
        </div>

        {driftNode?.drifted && (
          <div
            data-atelier-component="drift-banner"
            className="mb-4 border p-3 text-xs"
            style={{
              backgroundColor: "var(--warn-subtle)",
              borderColor: "var(--warn-border)",
              color: "var(--warn-text)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Upstream changed ({driftNode.staleReasons.length} dependenc
                  {driftNode.staleReasons.length === 1 ? "y" : "ies"})
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    void reconcileDrift({
                      artifactIds: [driftNode.id],
                      mode: "signal-agent",
                    })
                  }
                  className="at-btn-primary inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold"
                >
                  <RefreshCw className="h-3 w-3" />
                  Reconcile with Agent
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void reconcileDrift({
                      artifactIds: [driftNode.id],
                      mode: "mark-synced",
                    })
                  }
                  className="at-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold"
                >
                  <Check className="h-3 w-3" />
                  Mark Synced
                </button>
              </div>
            </div>
            <ul className="mt-2 space-y-0.5 text-[11px] opacity-90">
              {driftNode.staleReasons.slice(0, 4).map((r) => (
                <li key={r.upstreamId}>
                  • <strong>{r.upstreamLabel}</strong> ({r.upstreamPhase}) — {r.reason}
                </li>
              ))}
              {driftNode.staleReasons.length > 4 && (
                <li>• +{driftNode.staleReasons.length - 4} more upstream changes</li>
              )}
            </ul>
          </div>
        )}

        {template.blocks.includes("guidance-banner") && effectiveGuidance && (
          <details className="at-subtle at-border-subtle mb-4 border px-3 py-2 text-xs">
            <summary className="at-text-support flex cursor-pointer items-center gap-1.5 font-medium select-none">
              <Compass className="h-3.5 w-3.5 shrink-0" />
              <span>Authoring guidance</span>
            </summary>
            <p className="at-text-support mt-1.5 leading-relaxed">{effectiveGuidance}</p>
          </details>
        )}

        {template.blocks.includes("markdown-sections") &&
          (editing ? (
            <div className="space-y-3">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Document title"
                className="at-input w-full px-3 py-1.5 text-sm font-semibold"
              />
              <input
                type="text"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Short summary"
                className="at-input w-full px-3 py-1.5 text-xs"
              />
              <textarea
                rows={12}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="at-input w-full p-3 font-mono text-xs leading-relaxed"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setEditing(false)}
                  className="at-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold"
                >
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving || !title.trim()}
                  onClick={() => void handleSave()}
                  className="at-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                >
                  <Check className="h-3.5 w-3.5" />
                  Save Document
                </button>
              </div>
            </div>
          ) : (
              renderMarkdownSections(
                page,
                parseMarkdownSections(page),
                comments,
                diagrams,
                template.capabilities.sectionComments,
                onSelectTarget,
                onFocusComment,
                onNavigatePage,
              )
          ))}
      </article>

      {/* Template-declared interactive blocks rendered below the document body */}
      {renderEmbeddedBlock &&
        template.blocks
          .filter((b) => b !== "guidance-banner" && b !== "markdown-sections")
          .map((block) => {
            const node = renderEmbeddedBlock(block);
            return node ? <div key={block}>{node}</div> : null;
          })}

      <ConfirmDialog
        open={confirmDeleteOpen}
        title={`Delete "${page.title}"?`}
        description="This permanently removes the document file from this initiative. This action cannot be undone."
        confirmLabel="Delete Document"
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          void deletePage(page.slug).then(() => onDeleted?.());
        }}
      />
    </div>
  );
}
