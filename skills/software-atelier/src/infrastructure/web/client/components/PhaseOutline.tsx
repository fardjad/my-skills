import {
  BarChart3,
  BookOpen,
  Briefcase,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  HelpCircle,
  Inbox,
  Plus,
  Scale,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import {
  evaluatePhaseCompletion,
  type PageDocument,
  type PhaseId,
  type PlaybookPhase,
} from "../../../../model/index.ts";
import type { ClientSnapshot } from "../api.ts";

export type PhaseArtifactSection =
  | "sources"
  | "decisions"
  | "diagrams"
  | "glossary"
  | "plan"
  | "report"
  | "questions";

export type PhaseViewTarget =
  | { readonly kind: "initiative-overview" }
  | { readonly kind: "impact-report" }
  | { readonly kind: "overview" }
  | { readonly kind: "page"; readonly slug: string; readonly headingId?: string }
  | {
      readonly kind: "artifact";
      readonly section: PhaseArtifactSection;
      readonly anchorId?: string;
    };

export interface OutlineNode {
  readonly id: string;
  readonly phase: PhaseId;
  readonly label: string;
  readonly target?: PhaseViewTarget;
  readonly badge?: string;
  readonly badgePositive?: boolean;
  readonly badgeWarning?: boolean;
  readonly kind:
    | "phase"
    | "page"
    | "heading"
    | "source"
    | "decision"
    | "diagram"
    | "glossary"
    | "plan"
    | "report"
    | "question";
  readonly children?: readonly OutlineNode[];
}

function buildPhaseChildren(
  snapshot: ClientSnapshot,
  phase: PhaseId,
): readonly OutlineNode[] {
  const children: OutlineNode[] = [];

  const pages = snapshot.pages.filter((p) => p.phase === phase);
  const pageBySlug = new Map(pages.map((p) => [p.slug, p]));
  const childrenByParent = new Map<string, PageDocument[]>();
  const rootPages: PageDocument[] = [];

  for (const p of pages) {
    if (p.parentSlug && p.parentSlug !== p.slug && pageBySlug.has(p.parentSlug)) {
      const list = childrenByParent.get(p.parentSlug) ?? [];
      list.push(p);
      childrenByParent.set(p.parentSlug, list);
    } else {
      rootPages.push(p);
    }
  }

  const driftedIds = new Set(
    (snapshot.drift?.nodes ?? []).filter((n) => n.drifted).map((n) => n.id),
  );

  const buildPageNode = (p: PageDocument): OutlineNode => {
    const subPages = childrenByParent.get(p.slug) ?? [];
    const isDrifted = driftedIds.has(`page:${p.slug}`);
    return {
      id: `page-${p.slug}`,
      phase,
      label: p.title,
      target: { kind: "page", slug: p.slug },
      badge: isDrifted ? "stale" : p.status,
      badgePositive: !isDrifted && p.status === "approved",
      badgeWarning: isDrifted || p.status === "stale",
      kind: "page",
      ...(subPages.length > 0 ? { children: subPages.map(buildPageNode) } : {}),
    };
  };

  for (const p of rootPages) {
    children.push(buildPageNode(p));
  }

  if (phase === "discover") {
    children.push({
      id: `grp-sources-${phase}`,
      phase,
      label: "Discovery Sources",
      target: { kind: "artifact", section: "sources" },
      badge: String(snapshot.sources.length),
      kind: "source",
    });
  }

  if (phase === "discuss") {
    children.push({
      id: `grp-decisions-${phase}`,
      phase,
      label: "Living Decisions",
      target: { kind: "artifact", section: "decisions" },
      badge: String(snapshot.decisions.length),
      kind: "decision",
    });
  }

  if (phase === "model") {
    const diagrams = snapshot.diagrams.filter((d) => d.phase === "model");
    children.push({
      id: `grp-diagrams-${phase}`,
      phase,
      label: "Diagrams",
      target: { kind: "artifact", section: "diagrams" },
      badge: String(diagrams.length),
      kind: "diagram",
    });

    children.push({
      id: `grp-glossary-${phase}`,
      phase,
      label: "Glossary",
      target: { kind: "artifact", section: "glossary" },
      badge: String(snapshot.glossary.length),
      kind: "glossary",
    });
  }


  const openQuestions = snapshot.questions.filter(
    (q) => q.phase === phase && q.status === "open",
  );
  if (openQuestions.length > 0) {
    children.push({
      id: `grp-questions-${phase}`,
      phase,
      label: "Open Questions",
      target: { kind: "artifact", section: "questions" },
      badge: String(openQuestions.length),
      kind: "question",
    });
  }

  return children;
}

export function buildInitiativeTree(
  snapshot: ClientSnapshot,
  enabledPhases: readonly PhaseId[],
): {
  readonly enabled: readonly OutlineNode[];
  readonly disabled: readonly PlaybookPhase[];
} {
  const enabled: OutlineNode[] = [];
  const disabled: PlaybookPhase[] = [];

  for (const pbPhase of snapshot.playbook.phases) {
    if (!enabledPhases.includes(pbPhase.id)) {
      disabled.push(pbPhase);
      continue;
    }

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

    enabled.push({
      id: `phase-${pbPhase.id}`,
      phase: pbPhase.id,
      label: pbPhase.label,
      target: { kind: "overview" },
      badge: `${completion.metCount}/${completion.totalCount}`,
      badgePositive: completion.percent === 100 && completion.totalCount > 0,
      kind: "phase",
      children: buildPhaseChildren(snapshot, pbPhase.id),
    });
  }

  return { enabled, disabled };
}

function isNodeActive(
  node: OutlineNode,
  activePhase: PhaseId,
  selected: PhaseViewTarget,
): boolean {
  if (selected.kind === "initiative-overview") return false;
  if (node.phase !== activePhase || !node.target) return false;
  const nt = node.target;
  if (nt.kind === "overview" && selected.kind === "overview") return true;
  if (nt.kind === "page" && selected.kind === "page") {
    return nt.slug === selected.slug;
  }
  if (nt.kind === "artifact" && selected.kind === "artifact") {
    return nt.section === selected.section;
  }
  return false;
}

function NodeIcon({
  kind,
  expanded,
}: {
  readonly kind: OutlineNode["kind"];
  readonly expanded?: boolean;
}) {
  switch (kind) {
    case "phase":
      return expanded ? (
        <FolderOpen className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <Folder className="h-3.5 w-3.5 shrink-0" />
      );
    case "page":
      return <FileText className="h-3.5 w-3.5 shrink-0" />;
    case "source":
      return <Inbox className="h-3.5 w-3.5 shrink-0" />;
    case "decision":
      return <Scale className="h-3.5 w-3.5 shrink-0" />;
    case "diagram":
      return <GitBranch className="h-3.5 w-3.5 shrink-0" />;
    case "glossary":
      return <BookOpen className="h-3.5 w-3.5 shrink-0" />;
    case "plan":
      return <ClipboardList className="h-3.5 w-3.5 shrink-0" />;
    case "report":
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />;
    case "question":
      return <HelpCircle className="h-3.5 w-3.5 shrink-0" />;
    default:
      return null;
  }
}

function OutlineRow({
  node,
  depth,
  activePhase,
  selectedView,
  requiredPhases,
  selectionMode,
  selectedKeys,
  onToggleSelection,
  collapsedNodes,
  onToggle,
  onSelect,
  onRemovePhase,
  onDeletePage,
}: {
  readonly node: OutlineNode;
  readonly depth: number;
  readonly activePhase: PhaseId;
  readonly selectedView: PhaseViewTarget;
  readonly requiredPhases: ReadonlySet<PhaseId>;
  readonly selectionMode: boolean;
  readonly selectedKeys: ReadonlySet<string>;
  readonly onToggleSelection: (key: string) => void;
  readonly collapsedNodes: ReadonlySet<string>;
  readonly onToggle: (id: string) => void;
  readonly onSelect: (phase: PhaseId, target: PhaseViewTarget) => void;
  readonly onRemovePhase: (phase: PhaseId) => void;
  readonly onDeletePage: (slug: string) => void;
}) {
  const hasChildren = Boolean(node.children && node.children.length > 0);
  const isCollapsed = collapsedNodes.has(node.id);
  const isActive = isNodeActive(node, activePhase, selectedView);
  const canRemovePhase = node.kind === "phase" && !requiredPhases.has(node.phase);
  const deletablePageSlug =
    node.kind === "page" && node.target?.kind === "page" ? node.target.slug : null;
  const selectableKey = canRemovePhase
    ? `phase:${node.phase}`
    : deletablePageSlug
      ? `page:${deletablePageSlug}`
      : null;
  const isSelected = selectableKey ? selectedKeys.has(selectableKey) : false;

  return (
    <div>
      <div
        style={{
          paddingLeft: `${depth * 12 + 6}px`,
          ...(isActive
            ? {
                backgroundColor: "var(--accent-subtle)",
                color: "var(--text-default)",
                boxShadow: "inset 2px 0 0 var(--accent-bg)",
                borderLeft: "2px solid var(--accent-bg)",
              }
            : {}),
        }}
        onClick={() => {
          if (selectionMode && selectableKey) {
            onToggleSelection(selectableKey);
            return;
          }
          if (node.target) onSelect(node.phase, node.target);
          else if (hasChildren) onToggle(node.id);
        }}
        className={`group flex cursor-pointer items-center justify-between gap-1.5 py-1.5 pr-2 text-xs transition ${
          isActive
            ? "font-semibold"
            : node.kind === "phase"
              ? "font-semibold hover:opacity-80"
              : "at-text-support hover:opacity-80"
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {hasChildren ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggle(node.id);
              }}
              className="flex h-4 w-4 shrink-0 items-center justify-center opacity-70 hover:opacity-100"
              aria-label={isCollapsed ? "Expand" : "Collapse"}
            >
              {isCollapsed ? (
                <ChevronRight className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </button>
          ) : (
            <span className="inline-block h-4 w-4 shrink-0" />
          )}
          {selectionMode && selectableKey && (
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => onToggleSelection(selectableKey)}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Select ${node.label}`}
              className="h-3.5 w-3.5 shrink-0 cursor-pointer accent-sky-500"
            />
          )}
          <NodeIcon kind={node.kind} expanded={hasChildren && !isCollapsed} />
          <span className="truncate">{node.label}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!selectionMode && canRemovePhase && (
            <button
              type="button"
              title={`Remove optional phase ${node.label}`}
              aria-label={`Remove optional phase ${node.label}`}
              onClick={(e) => {
                e.stopPropagation();
                onRemovePhase(node.phase);
              }}
              className="at-text-muted hidden p-0.5 hover:text-red-400 group-hover:inline-flex"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
          {!selectionMode && deletablePageSlug && (
            <button
              type="button"
              title={`Delete ${node.label}`}
              aria-label={`Delete ${node.label}`}
              onClick={(e) => {
                e.stopPropagation();
                onDeletePage(deletablePageSlug);
              }}
              className="at-text-muted hidden p-0.5 hover:text-red-400 group-hover:inline-flex"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
          {node.badge && (
            <span
              className="at-subtle shrink-0 border px-1 py-0.2 font-mono text-[10px]"
              style={
                node.badgeWarning
                  ? {
                      backgroundColor: "var(--warn-subtle)",
                      borderColor: "var(--warn-border)",
                      color: "var(--warn-text)",
                    }
                  : !isActive && node.badgePositive
                    ? {
                        backgroundColor: "var(--positive-subtle)",
                        color: "var(--positive-text)",
                      }
                    : undefined
              }
            >
              {node.badge}
            </span>
          )}
        </div>
      </div>

      {hasChildren && !isCollapsed && (
        <div>
          {node.children?.map((child) => (
            <OutlineRow
              key={child.id}
              node={child}
              depth={depth + 1}
              activePhase={activePhase}
              selectedView={selectedView}
              requiredPhases={requiredPhases}
              selectionMode={selectionMode}
              selectedKeys={selectedKeys}
              onToggleSelection={onToggleSelection}
              collapsedNodes={collapsedNodes}
              onToggle={onToggle}
              onSelect={onSelect}
              onRemovePhase={onRemovePhase}
              onDeletePage={onDeletePage}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface PhaseOutlineProps {
  readonly snapshot: ClientSnapshot;
  readonly enabledPhases: readonly PhaseId[];
  readonly activePhase: PhaseId;
  readonly selectedView: PhaseViewTarget;
  readonly onSelect: (phase: PhaseId, target: PhaseViewTarget) => void;
  readonly onEnablePhase: (phase: PhaseId) => void;
  readonly onRemovePhase: (phase: PhaseId) => void;
  readonly onDeletePage: (slug: string) => void;
  readonly onBatchDelete: (items: {
    readonly pages: readonly string[];
    readonly phases: readonly PhaseId[];
  }) => void;
  readonly onSelectInitiative: (id: string) => void;
  readonly onNewInitiative: () => void;
  readonly onDeleteInitiative: (id: string) => void;
  readonly collapsed: boolean;
}

export function PhaseOutline({
  snapshot,
  enabledPhases,
  activePhase,
  selectedView,
  onSelect,
  onEnablePhase,
  onRemovePhase,
  onDeletePage,
  onBatchDelete,
  onSelectInitiative,
  onNewInitiative,
  onDeleteInitiative,
  collapsed,
}: PhaseOutlineProps) {
  const requiredPhases = new Set<PhaseId>(
    snapshot.playbook.requiredPhases ?? ["discover", "plan"],
  );
  const [collapsedNodes, setCollapsedNodes] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const p of snapshot.pages) {
      if (p.parentSlug) initial.add(`page-${p.parentSlug}`);
    }
    return initial;
  });
  const [activeInitiativeExpanded, setActiveInitiativeExpanded] = useState(true);
  const [query, setQuery] = useState("");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());

  const toggleSelection = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedKeys(new Set());
  };

  const triggerBatchDelete = () => {
    const pages: string[] = [];
    const phases: PhaseId[] = [];
    for (const key of selectedKeys) {
      if (key.startsWith("page:")) pages.push(key.slice(5));
      else if (key.startsWith("phase:")) phases.push(key.slice(6) as PhaseId);
    }
    if (pages.length === 0 && phases.length === 0) return;
    onBatchDelete({ pages, phases });
    exitSelectionMode();
  };

  const { enabled, disabled } = buildInitiativeTree(snapshot, enabledPhases);
  const needle = query.trim().toLowerCase();
  const filterNode = (node: OutlineNode): OutlineNode | null => {
    if (node.label.toLowerCase().includes(needle)) return node;
    const matchedChildren = (node.children ?? [])
      .map(filterNode)
      .filter((x): x is OutlineNode => x !== null);
    if (matchedChildren.length > 0) {
      return { ...node, children: matchedChildren };
    }
    return null;
  };
  const filteredEnabled = needle
    ? enabled.map(filterNode).filter((x): x is OutlineNode => x !== null)
    : enabled;

  const toggleNode = (id: string) => {
    setCollapsedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (collapsed) {
    return (
      <div className="flex flex-1 flex-col items-center gap-1 overflow-y-auto p-1.5">
        {snapshot.initiatives.map((init) => {
          const isActive = init.id === snapshot.activeInitiativeId;
          return (
            <button
              key={init.id}
              type="button"
              title={init.title}
              onClick={() => onSelectInitiative(init.id)}
              className={`flex h-8 w-8 items-center justify-center text-xs font-bold ${
                isActive ? "at-btn-primary" : "at-btn-secondary"
              }`}
            >
              {init.title.slice(0, 1).toUpperCase()}
            </button>
          );
        })}
        <button
          type="button"
          title="New initiative"
          onClick={onNewInitiative}
          className="at-btn-secondary mt-1 flex h-8 w-8 items-center justify-center"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
      data-atelier-component="phase-outline"
    >
      <div className="at-border-subtle shrink-0 space-y-2 border-b px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <span className="at-text-muted text-[10px] font-semibold tracking-wider uppercase">
            Initiatives
          </span>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                if (selectionMode) exitSelectionMode();
                else setSelectionMode(true);
              }}
              title={selectionMode ? "Exit multi-select" : "Select multiple items to delete"}
              className={`inline-flex shrink-0 items-center gap-1 px-1.5 py-0.5 text-[11px] font-semibold ${
                selectionMode ? "at-btn-primary" : "at-btn-secondary"
              }`}
              data-atelier-component="sidebar-select-toggle"
            >
              {selectionMode ? (
                <>
                  <X className="h-3 w-3" />
                  Done
                </>
              ) : (
                <>
                  <CheckSquare className="h-3 w-3" />
                  Select
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onNewInitiative}
              title="Start a new initiative from a Playbook"
              className="at-btn-secondary inline-flex shrink-0 items-center gap-1 px-1.5 py-0.5 text-[11px] font-semibold"
            >
              <Plus className="h-3 w-3" />
              New
            </button>
          </div>
        </div>
        {selectionMode && (
          <div
            data-atelier-component="sidebar-batch-bar"
            className="at-subtle flex items-center justify-between gap-2 border px-2 py-1.5 text-[11px]"
          >
            <span className="at-text-support font-medium">
              {selectedKeys.size} selected
            </span>
            <div className="flex items-center gap-1">
              {selectedKeys.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedKeys(new Set())}
                  className="at-text-muted px-1 hover:underline"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                disabled={selectedKeys.size === 0}
                onClick={triggerBatchDelete}
                className="inline-flex items-center gap-1 border px-2 py-0.5 font-semibold disabled:opacity-40"
                style={{
                  backgroundColor: "var(--danger-subtle)",
                  borderColor: "var(--danger-text)",
                  color: "var(--danger-text)",
                }}
              >
                <Trash2 className="h-3 w-3" />
                Delete ({selectedKeys.size})
              </button>
            </div>
          </div>
        )}
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter navigation…"
          className="at-input w-full px-2 py-1 text-xs"
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto py-1.5">
        {snapshot.initiatives
          .filter(
            (init) =>
              !needle ||
              init.id === snapshot.activeInitiativeId ||
              init.title.toLowerCase().includes(needle),
          )
          .map((init) => {
          const isActiveInit = init.id === snapshot.activeInitiativeId;
          const isOverviewSelected =
            isActiveInit && selectedView.kind === "initiative-overview";

          return (
            <div key={init.id} className="mb-1">
              {/* Initiative root node (depth 0) */}
              <div
                onClick={() => {
                  if (isActiveInit) {
                    onSelect(activePhase, { kind: "initiative-overview" });
                    setActiveInitiativeExpanded(true);
                  } else {
                    onSelectInitiative(init.id);
                    setActiveInitiativeExpanded(true);
                  }
                }}
                className={`group flex cursor-pointer items-center justify-between gap-1.5 px-2 py-1.5 text-xs transition ${
                  isOverviewSelected
                    ? "at-btn-primary font-bold"
                    : isActiveInit
                      ? "at-subtle font-bold"
                      : "at-text-support font-semibold hover:opacity-80"
                }`}
                data-atelier-component="initiative-tree-node"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isActiveInit) {
                        setActiveInitiativeExpanded((v) => !v);
                      } else {
                        onSelectInitiative(init.id);
                        setActiveInitiativeExpanded(true);
                      }
                    }}
                    className="p-0.5 opacity-70 hover:opacity-100"
                    aria-label={
                      isActiveInit && activeInitiativeExpanded
                        ? "Collapse initiative"
                        : "Expand initiative"
                    }
                  >
                    {isActiveInit && activeInitiativeExpanded ? (
                      <ChevronDown className="h-3 w-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3" />
                    )}
                  </button>
                  <Briefcase className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{init.title}</span>
                </div>

                {snapshot.initiatives.length > 1 && (
                  <button
                    type="button"
                    title={`Delete initiative "${init.title}"`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteInitiative(init.id);
                    }}
                    className="p-0.5 opacity-0 transition hover:opacity-100 group-hover:opacity-60"
                    aria-label={`Delete initiative ${init.title}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>

              {/* Phases & documents nested directly inside the active initiative (depth 1+) */}
              {isActiveInit && activeInitiativeExpanded && (
                <div className="at-border-subtle ml-3 border-l pl-0.5">
                  {/* Dedicated initiative-level Atelier Impact report (separate from templates/phases) */}
                  {(!needle ||
                    "atelier impact report measures effectiveness value".includes(needle)) && (
                    <div
                      onClick={() => onSelect(activePhase, { kind: "impact-report" })}
                      style={
                        selectedView.kind === "impact-report"
                          ? {
                              backgroundColor: "var(--accent-subtle)",
                              color: "var(--text-default)",
                              boxShadow: "inset 2px 0 0 var(--accent-bg)",
                              borderLeft: "2px solid var(--accent-bg)",
                            }
                          : undefined
                      }
                      className={`flex cursor-pointer items-center justify-between gap-1.5 py-1.5 pl-2 pr-2 text-xs transition ${
                        selectedView.kind === "impact-report"
                          ? "font-semibold"
                          : "at-text-support font-medium hover:opacity-80"
                      }`}
                      data-atelier-component="impact-report-nav"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="inline-block h-4 w-4 shrink-0" />
                        <BarChart3 className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent-text)" }} />
                        <span className="truncate">Atelier Impact</span>
                      </div>
                      {snapshot.impactReport && (
                        <span
                          className="at-subtle shrink-0 border px-1 py-0.2 font-mono text-[10px]"
                          style={
                            snapshot.impactReport.verdict === "validated"
                              ? {
                                  backgroundColor: "var(--positive-subtle)",
                                  color: "var(--positive-text)",
                                }
                              : snapshot.impactReport.verdict === "partial"
                                ? {
                                    backgroundColor: "var(--warn-subtle)",
                                    borderColor: "var(--warn-border)",
                                    color: "var(--warn-text)",
                                  }
                                : undefined
                          }
                        >
                          {snapshot.impactReport.metCount}/{snapshot.impactReport.evaluatedCount}
                        </span>
                      )}
                    </div>
                  )}

                  {filteredEnabled.length === 0 ? (
                    <div className="at-text-muted px-3 py-2 text-xs">
                      No matching items.
                    </div>
                  ) : (
                    filteredEnabled.map((node) => (
                      <OutlineRow
                        key={node.id}
                        node={node}
                        depth={1}
                        activePhase={activePhase}
                        selectedView={selectedView}
                        requiredPhases={requiredPhases}
                        selectionMode={selectionMode}
                        selectedKeys={selectedKeys}
                        onToggleSelection={toggleSelection}
                        collapsedNodes={needle ? new Set() : collapsedNodes}
                        onToggle={toggleNode}
                        onSelect={onSelect}
                        onRemovePhase={onRemovePhase}
                        onDeletePage={onDeletePage}
                      />
                    ))
                  )}

                  {disabled.length > 0 && (
                    <div className="mt-1 space-y-1 px-2 pb-1">
                      {disabled.map((pbPhase) => (
                        <button
                          key={pbPhase.id}
                          type="button"
                          onClick={() => onEnablePhase(pbPhase.id)}
                          className="at-border at-text-support flex w-full items-center gap-1.5 border border-dashed px-2 py-1 text-left text-[11px] hover:opacity-80"
                        >
                          <Plus className="h-3 w-3 shrink-0" />
                          <span className="truncate">{pbPhase.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
