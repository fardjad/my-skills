import { ListPlus, MessageSquarePlus, Send, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type {
  CommentTarget,
  PhaseId,
  TextSelectionMetadata,
} from "../../../../model/index.ts";
import { postComment } from "../api.ts";

interface TextSelectionCommenterProps {
  readonly disabled: boolean;
  readonly activePhase: PhaseId;
  readonly selfDev: boolean;
  readonly onSubmitted?: (targetMode: "workspace" | "self-dev") => void;
}

interface HighlightBox {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

interface CapturedSelection {
  readonly quote: string;
  readonly label: string;
  readonly selector: string;
  readonly metadata: TextSelectionMetadata;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly rects: readonly HighlightBox[];
}

function isEditableElement(node: Node | null): boolean {
  const el =
    node instanceof Element ? node : (node?.parentElement ?? null);
  if (!el) return false;
  return Boolean(
    el.closest(
      "input, textarea, select, [contenteditable='true'], [data-text-selection-popover], [data-region-overlay], [data-self-dev-overlay]",
    ),
  );
}

function extractSelectionMetadata(range: Range, quote: string): CapturedSelection | null {
  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;

  const clientRects = Array.from(range.getClientRects())
    .filter((r) => r.width > 1 && r.height > 1)
    .map((r) => ({
      top: r.top,
      left: r.left,
      width: r.width,
      height: r.height,
    }));

  const commonEl =
    range.commonAncestorContainer instanceof Element
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
  if (!commonEl) return null;

  const compEl = commonEl.closest<HTMLElement>("[data-atelier-component]");
  const containerComponent = compEl?.dataset.atelierComponent;

  const pageEl = commonEl.closest<HTMLElement>("article[id^='page-']");
  const pageSlug = pageEl?.id.replace(/^page-/, "");

  const sectionEl = commonEl.closest<HTMLElement>("[id]");
  const headingEl =
    sectionEl?.querySelector("h1, h2, h3, h4") ??
    commonEl.closest("div")?.querySelector("h1, h2, h3, h4");
  const heading = headingEl?.textContent?.replace(/\s+/g, " ").trim().slice(0, 80);

  const blockEl =
    commonEl.closest<HTMLElement>("p, li, td, th, h1, h2, h3, h4, pre, blockquote, div") ??
    commonEl;
  const blockText = blockEl.textContent?.replace(/\s+/g, " ").trim() ?? "";
  const idx = blockText.indexOf(quote);
  const prefix =
    idx > 0 ? blockText.slice(Math.max(0, idx - 40), idx).trim() : undefined;
  const suffix =
    idx >= 0
      ? blockText.slice(idx + quote.length, idx + quote.length + 40).trim()
      : undefined;

  const selector = pageSlug
    ? `#page-${pageSlug}`
    : containerComponent
      ? `[data-atelier-component="${containerComponent}"]`
      : commonEl.tagName.toLowerCase();

  const clippedQuote = quote.length > 48 ? `${quote.slice(0, 48)}…` : quote;
  const label = heading
    ? `"${clippedQuote}" (${heading})`
    : pageSlug
      ? `"${clippedQuote}" (${pageSlug})`
      : `"${clippedQuote}"`;

  return {
    quote: quote.slice(0, 400),
    label,
    selector,
    metadata: {
      quote: quote.slice(0, 400),
      ...(prefix ? { prefix } : {}),
      ...(suffix ? { suffix } : {}),
      ...(containerComponent ? { containerComponent } : {}),
      ...(heading ? { heading } : {}),
      ...(pageSlug ? { pageSlug } : {}),
    },
    anchorX: rect.left + rect.width / 2,
    anchorY: rect.bottom,
    rects: clientRects.length > 0
      ? clientRects
      : [{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }],
  };
}

export function TextSelectionCommenter({
  disabled,
  activePhase,
  selfDev,
  onSubmitted,
}: TextSelectionCommenterProps) {
  const [captured, setCaptured] = useState<CapturedSelection | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [body, setBody] = useState("");
  const [targetMode, setTargetMode] = useState<"workspace" | "self-dev">("workspace");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const composerOpenRef = useRef(false);
  const rangeRef = useRef<Range | null>(null);
  const rafRef = useRef<number | null>(null);

  const closeAll = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    composerOpenRef.current = false;
    rangeRef.current = null;
    setComposerOpen(false);
    setCaptured(null);
    setBody("");
    setError(null);
  };

  useEffect(() => {
    if (disabled) {
      closeAll();
      return;
    }

    const handleSelectionEnd = (e: Event) => {
      if (composerOpenRef.current) return;
      if (
        e.target instanceof Element &&
        e.target.closest("[data-text-selection-popover]")
      ) {
        return;
      }

      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        if (composerOpenRef.current) return;

        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
          rangeRef.current = null;
          setCaptured(null);
          return;
        }
        const range = sel.getRangeAt(0);
        if (
          isEditableElement(range.startContainer) ||
          isEditableElement(range.endContainer)
        ) {
          rangeRef.current = null;
          setCaptured(null);
          return;
        }
        const text = sel.toString().replace(/\s+/g, " ").trim();
        if (text.length < 2) {
          rangeRef.current = null;
          setCaptured(null);
          return;
        }
        const extracted = extractSelectionMetadata(range, text);
        if (extracted) {
          rangeRef.current = range.cloneRange();
          setCaptured(extracted);
          setError(null);
        }
      });
    };

    const handleMouseDown = (e: MouseEvent) => {
      if (
        e.target instanceof Element &&
        e.target.closest("[data-text-selection-popover]")
      ) {
        return;
      }
      if (composerOpenRef.current) {
        closeAll();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeAll();
      }
    };

    const syncRects = () => {
      const range = rangeRef.current;
      if (!range) return;
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      const clientRects = Array.from(range.getClientRects())
        .filter((r) => r.width > 1 && r.height > 1)
        .map((r) => ({
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
        }));
      setCaptured((prev) =>
        prev
          ? {
              ...prev,
              anchorX: rect.left + rect.width / 2,
              anchorY: rect.bottom,
              rects:
                clientRects.length > 0
                  ? clientRects
                  : [{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }],
            }
          : null,
      );
    };

    document.addEventListener("mouseup", handleSelectionEnd);
    document.addEventListener("keyup", handleSelectionEnd);
    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", syncRects, true);
    window.addEventListener("resize", syncRects);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      document.removeEventListener("mouseup", handleSelectionEnd);
      document.removeEventListener("keyup", handleSelectionEnd);
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", syncRects, true);
      window.removeEventListener("resize", syncRects);
    };
  }, [disabled]);

  if (disabled || !captured) return null;

  const submit = async (immediate: boolean) => {
    if (!body.trim()) return;
    setSending(true);
    setError(null);
    try {
      const target: CommentTarget = {
        kind: "text-selection",
        id: `sel-${Date.now().toString(36)}`,
        label: captured.label,
        selector: captured.selector,
        textSelection: captured.metadata,
      };
      await postComment({
        phase: activePhase,
        target,
        body: body.trim(),
        immediate,
        signalTarget: targetMode,
        context: {
          phase: activePhase,
          selfDev: targetMode === "self-dev",
          uiFrozen: false,
          urlPath: window.location.pathname,
          targetExcerpt: captured.quote,
          viewport: { width: window.innerWidth, height: window.innerHeight },
        },
      });
      window.getSelection()?.removeAllRanges();
      closeAll();
      onSubmitted?.(targetMode);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  // Persistent visual highlight boxes over the selected text lines so focus into the textarea never hides where you are commenting
  const selectionHighlight = (
    <div className="pointer-events-none fixed inset-0 z-30">
      {captured.rects.map((r, i) => (
        <div
          key={i}
          style={{
            top: r.top - 1,
            left: r.left - 1,
            width: r.width + 2,
            height: r.height + 2,
            backgroundColor: "color-mix(in srgb, var(--accent-bg) 22%, transparent)",
            borderBottom: "2px solid var(--accent-bg)",
          }}
          className="fixed"
        />
      ))}
    </div>
  );

  if (!composerOpen) {
    const left = Math.min(window.innerWidth - 170, Math.max(12, captured.anchorX - 75));
    const top = Math.min(window.innerHeight - 44, Math.max(56, captured.anchorY + 8));
    return (
      <>
        {selectionHighlight}
        <div
          data-text-selection-popover
          style={{ top, left }}
          className="fixed z-40"
        >
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
              }
              composerOpenRef.current = true;
              setTargetMode("workspace");
              setComposerOpen(true);
            }}
            className="at-btn-primary inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-semibold"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            Add Comment
          </button>
        </div>
      </>
    );
  }

  const popoverLeft = Math.min(window.innerWidth - 380, Math.max(12, captured.anchorX - 180));
  const popoverTop = Math.min(window.innerHeight - 290, Math.max(56, captured.anchorY + 10));

  return (
    <>
      {selectionHighlight}
      <div
        data-text-selection-popover
        style={{
          top: popoverTop,
          left: popoverLeft,
          width: 368,
          borderColor: "var(--accent-bg)",
        }}
        className="at-surface fixed z-40 border-2 p-3.5 text-xs"
      >
        <div className="mb-2 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-semibold">
              <MessageSquarePlus className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent-text)" }} />
              <span>Commenting on Selected Text</span>
            </div>
            <div className="at-text-muted mt-0.5 truncate font-mono text-[10px]">
              {captured.metadata.pageSlug
                ? `doc: ${captured.metadata.pageSlug}`
                : captured.selector}
              {captured.metadata.heading ? ` › ${captured.metadata.heading}` : ""}
            </div>
          </div>
          <button
            type="button"
            onClick={closeAll}
            className="at-text-muted p-0.5 hover:opacity-70"
            aria-label="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <blockquote
          className="at-subtle at-text-support mb-2.5 line-clamp-3 border-l-2 px-2.5 py-1.5 text-[11px] italic"
          style={{ borderLeftColor: "var(--accent-bg)" }}
        >
          “{captured.quote}”
        </blockquote>

        {selfDev && (
          <div className="mb-2 flex gap-1">
            <button
              type="button"
              onClick={() => setTargetMode("workspace")}
              className={`flex-1 py-1 text-[11px] font-semibold ${
                targetMode === "workspace" ? "at-btn-primary" : "at-btn-secondary"
              }`}
            >
              Project Agent
            </button>
            <button
              type="button"
              onClick={() => setTargetMode("self-dev")}
              className={`flex-1 py-1 text-[11px] font-semibold ${
                targetMode === "self-dev" ? "at-btn-primary" : "at-btn-secondary"
              }`}
            >
              Self-Dev UI
            </button>
          </div>
        )}

        <textarea
          rows={3}
          autoFocus
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && body.trim()) {
              e.preventDefault();
              void submit(false);
            }
          }}
          placeholder="Write feedback for this excerpt… (⌘↵ to add to queue)"
          className="at-input w-full p-2 text-xs"
        />

        {error && (
          <p
            className="mt-2 border px-2 py-1 text-[11px]"
            style={{
              backgroundColor: "var(--warn-subtle)",
              borderColor: "var(--warn-border)",
              color: "var(--warn-text)",
            }}
          >
            {error}
          </p>
        )}

        <div className="mt-2.5 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={!body.trim() || sending}
            onClick={() => void submit(false)}
            className="at-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold disabled:opacity-40"
          >
            <ListPlus className="h-3.5 w-3.5" />
            Add to Queue
          </button>
          <button
            type="button"
            disabled={!body.trim() || sending}
            onClick={() => void submit(true)}
            className="at-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
            Send Now
          </button>
        </div>
      </div>
    </>
  );
}
