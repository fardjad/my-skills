import {
  ChevronDown,
  ChevronRight,
  Crosshair,
  ListPlus,
  Send,
  Snowflake,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Comment, PhaseId } from "../../../../model/index.ts";
import { flushComments, postComment } from "../api.ts";
import { CommentItem } from "./CommentItem.tsx";

interface SelfDevInspectorProps {
  readonly active: boolean;
  readonly activePhase: PhaseId;
  readonly frozen: boolean;
  readonly selfDevComments: readonly Comment[];
  readonly onToggleFreeze: () => void;
}

interface HighlightBox {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
  readonly label: string;
}

function describeElement(el: HTMLElement): string {
  const comp = el.dataset.atelierComponent;
  const tag = el.tagName.toLowerCase();
  const id = el.id ? `#${el.id}` : "";
  return comp ? `<${tag} [${comp}]>` : `<${tag}${id}>`;
}

function buildSelector(el: HTMLElement): string {
  const parts: string[] = [];
  let cur: HTMLElement | null = el;
  while (cur && cur.id !== "root" && cur !== document.body) {
    const comp = cur.dataset.atelierComponent;
    const tag = cur.tagName.toLowerCase();
    if (comp) {
      parts.unshift(`[data-atelier-component="${comp}"]`);
      break;
    }
    if (cur.id) {
      parts.unshift(`${tag}#${cur.id}`);
      break;
    }
    const parent: HTMLElement | null = cur.parentElement;
    if (parent) {
      const sameTagSiblings = Array.from(parent.children).filter(
        (c) => c.tagName === cur?.tagName,
      );
      if (sameTagSiblings.length > 1) {
        const idx = sameTagSiblings.indexOf(cur) + 1;
        parts.unshift(`${tag}:nth-of-type(${idx})`);
      } else {
        parts.unshift(tag);
      }
    } else {
      parts.unshift(tag);
    }
    cur = parent;
  }
  return parts.join(" > ") || el.tagName.toLowerCase();
}

function measureBox(el: HTMLElement): HighlightBox {
  const rect = el.getBoundingClientRect();
  return {
    top: rect.top,
    left: rect.left,
    width: rect.width,
    height: rect.height,
    label: describeElement(el),
  };
}

function getInspectableChildren(el: HTMLElement): HTMLElement[] {
  return Array.from(el.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && !child.hasAttribute("data-self-dev-overlay"),
  );
}

interface TreeNodeProps {
  readonly element: HTMLElement;
  readonly depth: number;
  readonly selectedEl: HTMLElement | null;
  readonly expanded: ReadonlySet<HTMLElement>;
  readonly onToggle: (el: HTMLElement) => void;
  readonly onSelect: (el: HTMLElement) => void;
  readonly onHover: (el: HTMLElement | null) => void;
}

function DomTreeNode({
  element,
  depth,
  selectedEl,
  expanded,
  onToggle,
  onSelect,
  onHover,
}: TreeNodeProps) {
  const children = getInspectableChildren(element);
  const isExpanded = expanded.has(element);
  const isSelected = selectedEl === element;
  const comp = element.dataset.atelierComponent;
  const tag = element.tagName.toLowerCase();
  const directText = Array.from(element.childNodes)
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent?.trim() ?? "")
    .join(" ")
    .trim()
    .slice(0, 28);

  return (
    <div>
      <div
        style={{
          paddingLeft: `${depth * 12 + 4}px`,
          ...(isSelected
            ? {
                backgroundColor: "var(--warn-subtle)",
                color: "var(--warn-text)",
              }
            : {}),
        }}
        onMouseEnter={() => onHover(element)}
        onMouseLeave={() => onHover(null)}
        onClick={() => onSelect(element)}
        className={`flex cursor-pointer items-center gap-1 px-1.5 py-0.5 font-mono text-[11px] ${
          isSelected ? "font-semibold" : "at-text-support hover:opacity-90"
        }`}
      >
        {children.length > 0 ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggle(element);
            }}
            className="at-text-muted p-0.5 hover:opacity-80"
            aria-label={isExpanded ? "Collapse" : "Expand"}
          >
            {isExpanded ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
          </button>
        ) : (
          <span className="inline-block w-4" />
        )}
        <span style={{ color: "var(--accent-text)" }}>&lt;{tag}&gt;</span>
        {comp && (
          <span
            className="px-1 text-[10px] font-medium"
            style={{
              backgroundColor: "var(--warn-subtle)",
              color: "var(--warn-text)",
            }}
          >
            {comp}
          </span>
        )}
        {directText && (
          <span className="at-text-muted truncate">"{directText}"</span>
        )}
      </div>

      {isExpanded &&
        children.map((child, idx) => (
          <DomTreeNode
            key={`${child.tagName}-${idx}`}
            element={child}
            depth={depth + 1}
            selectedEl={selectedEl}
            expanded={expanded}
            onToggle={onToggle}
            onSelect={onSelect}
            onHover={onHover}
          />
        ))}
    </div>
  );
}

export function SelfDevInspector({
  active,
  activePhase,
  frozen,
  selfDevComments,
  onToggleFreeze,
}: SelfDevInspectorProps) {
  const queuedComments = selfDevComments.filter((c) => c.status === "queued");
  const [picking, setPicking] = useState(true);
  const [selectedEl, setSelectedEl] = useState<HTMLElement | null>(null);
  const [hoveredBox, setHoveredBox] = useState<HighlightBox | null>(null);
  const [selectedBox, setSelectedBox] = useState<HighlightBox | null>(null);
  const [expanded, setExpanded] = useState<Set<HTMLElement>>(() => new Set());
  const [instruction, setInstruction] = useState("");
  const [sending, setSending] = useState(false);

  const rootEl =
    typeof document !== "undefined"
      ? (document.querySelector<HTMLElement>('[data-atelier-component="app-shell"]') ??
        document.getElementById("root"))
      : null;

  const selectElement = useCallback((el: HTMLElement) => {
    setSelectedEl(el);
    setSelectedBox(measureBox(el));
    setPicking(false);
    // Auto-expand ancestor chain in the tree
    setExpanded((prev) => {
      const next = new Set(prev);
      let cur: HTMLElement | null = el;
      while (cur && cur !== document.body) {
        next.add(cur);
        cur = cur.parentElement;
      }
      return next;
    });
  }, []);

  // Initialize tree with root expanded when opened
  useEffect(() => {
    if (!active || !rootEl) return;
    setExpanded((prev) => {
      const next = new Set(prev);
      next.add(rootEl);
      for (const child of getInspectableChildren(rootEl)) {
        next.add(child);
      }
      return next;
    });
  }, [active, rootEl]);

  // Keep selected highlight aligned on scroll/resize
  useEffect(() => {
    if (!active || !selectedEl) {
      setSelectedBox(null);
      return;
    }
    const sync = () => {
      if (document.contains(selectedEl)) {
        setSelectedBox(measureBox(selectedEl));
      }
    };
    sync();
    window.addEventListener("scroll", sync, true);
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("scroll", sync, true);
      window.removeEventListener("resize", sync);
    };
  }, [active, selectedEl]);

  // When frozen, block dismiss/state-changing events outside the inspector overlay
  // so open menus, dropdowns, popovers, and hover states stay pinned in place.
  useEffect(() => {
    if (!active || !frozen) return;
    setPicking(true);

    const blockOutside = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-self-dev-overlay]")) return;
      if (event.type === "keydown") {
        const ke = event as KeyboardEvent;
        const isFreezeCombo =
          (ke.metaKey || ke.ctrlKey) && ke.shiftKey && ke.key.toLowerCase() === "f";
        if (isFreezeCombo) return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
    };

    const blockedEvents = [
      "pointerdown",
      "mousedown",
      "pointerup",
      "mouseup",
      "focusout",
      "blur",
      "mouseout",
      "mouseleave",
      "pointerout",
      "pointerleave",
    ] as const;

    for (const type of blockedEvents) {
      window.addEventListener(type, blockOutside, true);
    }
    return () => {
      for (const type of blockedEvents) {
        window.removeEventListener(type, blockOutside, true);
      }
    };
  }, [active, frozen]);

  // Interactive hover + click picking on the live page
  useEffect(() => {
    if (!active || !picking) {
      setHoveredBox(null);
      return;
    }

    const handleMove = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target || target.closest("[data-self-dev-overlay]")) {
        setHoveredBox(null);
        return;
      }
      setHoveredBox(measureBox(target));
    };

    const handleClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target || target.closest("[data-self-dev-overlay]")) return;
      event.preventDefault();
      event.stopPropagation();
      setHoveredBox(null);
      selectElement(target);
    };

    document.addEventListener("mousemove", handleMove, true);
    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("mousemove", handleMove, true);
      document.removeEventListener("click", handleClick, true);
    };
  }, [active, picking, selectElement]);

  if (!active) return null;

  const toggleNode = (el: HTMLElement) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(el)) next.delete(el);
      else next.add(el);
      return next;
    });
  };

  const selector = selectedEl ? buildSelector(selectedEl) : "";
  const label = selectedEl
    ? selectedEl.dataset.atelierComponent ??
      (selectedEl.textContent?.trim().slice(0, 48) || selectedEl.tagName.toLowerCase())
    : "";

  const submit = async (immediate: boolean) => {
    if (!instruction.trim()) return;
    setSending(true);
    try {
      const excerpt = selectedEl?.textContent?.replace(/\s+/g, " ").trim().slice(0, 140);
      await postComment({
        phase: activePhase,
        target: {
          kind: "ui-element",
          id: selector || "app-shell",
          label: label || "Atelier UI",
          selector: selector || "body",
        },
        body: instruction.trim(),
        immediate,
        signalTarget: "self-dev",
        context: {
          phase: activePhase,
          selfDev: true,
          uiFrozen: frozen,
          urlPath: window.location.pathname,
          ...(excerpt ? { targetExcerpt: excerpt } : {}),
          viewport: { width: window.innerWidth, height: window.innerHeight },
        },
      });
      setInstruction("");
    } finally {
      setSending(false);
    }
  };

  const flushBatch = async () => {
    if (queuedComments.length === 0) return;
    setSending(true);
    try {
      await flushComments("self-dev");
    } finally {
      setSending(false);
    }
  };

  const parentEl =
    selectedEl?.parentElement &&
    selectedEl.parentElement !== document.body &&
    selectedEl.parentElement.id !== "root"
      ? selectedEl.parentElement
      : null;

  return (
    <>
      {hoveredBox && (
        <div
          data-self-dev-overlay
          className="pointer-events-none fixed z-40 border-2 border-blue-500 bg-blue-500/10 transition-all duration-75"
          style={{
            top: hoveredBox.top,
            left: hoveredBox.left,
            width: hoveredBox.width,
            height: hoveredBox.height,
          }}
        >
          <span className="absolute -top-5 left-0 rounded bg-blue-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
            {hoveredBox.label}
          </span>
        </div>
      )}

      {selectedBox && (
        <div
          data-self-dev-overlay
          className="pointer-events-none fixed z-40 border-2 border-amber-500 bg-amber-400/10"
          style={{
            top: selectedBox.top,
            left: selectedBox.left,
            width: selectedBox.width,
            height: selectedBox.height,
          }}
        >
          <span className="absolute -top-5 left-0 rounded bg-amber-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
            {selectedBox.label}
          </span>
        </div>
      )}

      <div data-self-dev-overlay className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="at-border-subtle flex items-center justify-between border-b px-3 py-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide uppercase">
            <Crosshair className="h-3.5 w-3.5" style={{ color: "var(--warn-text)" }} />
            <span>Inspector</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleFreeze}
              title="Freeze UI state so open menus/popovers stay open (⌘⇧F)"
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold ${
                frozen ? "at-btn-primary" : "at-btn-secondary"
              }`}
            >
              <Snowflake className="h-3 w-3" />
              {frozen ? "Frozen" : "Freeze"}
            </button>
            <button
              type="button"
              onClick={() => setPicking((p) => !p)}
              className={`px-2 py-1 text-[11px] font-semibold ${
                picking ? "at-btn-primary" : "at-btn-secondary"
              }`}
            >
              {picking ? "Picking…" : "Pick"}
            </button>
          </div>
        </div>

        <div className="at-border-subtle min-h-40 flex-1 overflow-auto border-b p-2">
          <div className="at-text-muted mb-1.5 flex items-center justify-between px-1.5 text-[10px] font-semibold tracking-wide uppercase">
            <span>Element Tree</span>
            {parentEl && (
              <button
                type="button"
                onClick={() => selectElement(parentEl)}
                className="font-medium normal-case hover:underline"
                style={{ color: "var(--accent-text)" }}
              >
                Select Parent ↑
              </button>
            )}
          </div>
          {rootEl ? (
            <DomTreeNode
              element={rootEl}
              depth={0}
              selectedEl={selectedEl}
              expanded={expanded}
              onToggle={toggleNode}
              onSelect={selectElement}
              onHover={(el) => setHoveredBox(el ? measureBox(el) : null)}
            />
          ) : (
            <p className="at-text-muted px-2 text-xs">No root element found.</p>
          )}
        </div>

        <div className="space-y-3 p-3">
          <div className="at-subtle truncate border px-2.5 py-1.5 font-mono text-[11px]">
            {selector || "Click an element on the page or in the tree"}
          </div>
          <textarea
            rows={3}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="Describe the UI or behavior change for the agent…"
            className="at-input w-full p-2 text-sm"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={sending || !instruction.trim()}
              onClick={() => void submit(false)}
              className="at-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              <ListPlus className="h-3.5 w-3.5" />
              Add to Queue
            </button>
            <button
              type="button"
              disabled={sending || !instruction.trim()}
              onClick={() => void submit(true)}
              className="at-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              Send Now
            </button>
          </div>

          {selfDevComments.length > 0 && (
            <div className="at-border-subtle border-t pt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="at-text-support text-[10px] font-semibold tracking-wide uppercase">
                  UI Comments ({queuedComments.length} queued / {selfDevComments.length})
                </span>
                {queuedComments.length > 0 && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => void flushBatch()}
                    className="at-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40"
                  >
                    <Send className="h-3 w-3" />
                    Process All ({queuedComments.length})
                  </button>
                )}
              </div>
              <ul className="max-h-44 space-y-1.5 overflow-auto">
                {selfDevComments.map((c) => (
                  <CommentItem key={c.id} comment={c} showPhase={false} />
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
