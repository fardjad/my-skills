import { ListPlus, RotateCcw, Send, SquareDashedMousePointer, X } from "lucide-react";
import { type PointerEvent as ReactPointerEvent, useEffect, useState } from "react";
import type { CommentTarget, PhaseId, ScreenRegionMetadata } from "../../../../model/index.ts";
import { postComment } from "../api.ts";

interface RegionCommentOverlayProps {
  readonly active: boolean;
  readonly activePhase: PhaseId;
  readonly selfDev: boolean;
  readonly onSubmitted?: (targetMode: "workspace" | "self-dev") => void;
  readonly onClose: () => void;
}

interface DrawnRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface DetectedRegion {
  readonly rect: DrawnRect;
  readonly label: string;
  readonly selector: string;
  readonly metadata: ScreenRegionMetadata;
}

function rectsOverlap(a: DrawnRect, b: DOMRect): boolean {
  if (b.width === 0 || b.height === 0) return false;
  return (
    a.x < b.right &&
    a.x + a.width > b.left &&
    a.y < b.bottom &&
    a.y + a.height > b.top
  );
}

function detectContextUnderRect(rect: DrawnRect): DetectedRegion {
  const candidates = Array.from(
    document.querySelectorAll<Element>(
      "[data-atelier-component], svg [data-id], article, section > div, h1, h2, h3, li",
    ),
  ).filter((el) => !el.closest("[data-region-overlay]") && !el.closest("[data-self-dev-overlay]"));

  const matchedComponents = new Set<string>();
  const textSnippets: string[] = [];
  let primarySelector = "main";

  // Sort smallest area first so most specific components/nodes win
  const overlapping = candidates
    .map((el) => ({ el, box: el.getBoundingClientRect() }))
    .filter(({ box }) => rectsOverlap(rect, box))
    .sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height);

  for (const { el } of overlapping) {
    const htmlEl = el as HTMLElement;
    const comp = htmlEl.dataset?.atelierComponent;
    const dataId = el.getAttribute("data-id");

    if (dataId) {
      matchedComponents.add(`diagram:${dataId}`);
      if (primarySelector === "main") primarySelector = `[data-id="${dataId}"]`;
    } else if (comp && comp !== "app-shell") {
      matchedComponents.add(comp);
      if (primarySelector === "main") primarySelector = `[data-atelier-component="${comp}"]`;
    }

    const txt = el.textContent?.replace(/\s+/g, " ").trim();
    if (txt && txt.length > 0 && textSnippets.length < 4) {
      const clipped = txt.slice(0, 90);
      if (!textSnippets.some((s) => s.includes(clipped) || clipped.includes(s))) {
        textSnippets.push(clipped);
      }
    }
  }

  const components = Array.from(matchedComponents).slice(0, 5);
  const textExcerpt = textSnippets.join(" · ").slice(0, 220);
  const label =
    components.length > 0
      ? `Area over ${components.slice(0, 2).join(", ")}${components.length > 2 ? ` +${components.length - 2}` : ""}`
      : textSnippets[0]
        ? `Area: "${textSnippets[0].slice(0, 36)}"`
        : `Screen region (${Math.round(rect.width)}×${Math.round(rect.height)})`;

  return {
    rect,
    label,
    selector: primarySelector,
    metadata: {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      matchedComponents: components,
      ...(textExcerpt ? { textExcerpt } : {}),
    },
  };
}

export function RegionCommentOverlay({
  active,
  activePhase,
  selfDev,
  onSubmitted,
  onClose,
}: RegionCommentOverlayProps) {
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [draftRect, setDraftRect] = useState<DrawnRect | null>(null);
  const [detected, setDetected] = useState<DetectedRegion | null>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [targetMode, setTargetMode] = useState<"workspace" | "self-dev">("workspace");
  const [sending, setSending] = useState(false);

  // Freeze background dismiss/hover events while region capture is active
  useEffect(() => {
    if (!active) {
      setDragStart(null);
      setDraftRect(null);
      setDetected(null);
      setBody("");
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };

    const blockOutside = (event: Event) => {
      if (
        event.target instanceof Element &&
        event.target.closest("[data-region-overlay]")
      ) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
    };

    const blocked = ["focusout", "blur", "mouseout", "mouseleave", "pointerleave"] as const;
    window.addEventListener("keydown", onKeyDown, true);
    for (const type of blocked) {
      window.addEventListener(type, blockOutside, true);
    }
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      for (const type of blocked) {
        window.removeEventListener(type, blockOutside, true);
      }
    };
  }, [active, onClose]);

  if (!active) return null;

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (detected) return;
    if ((e.target as HTMLElement).closest("[data-region-popover]")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragStart({ x: e.clientX, y: e.clientY });
    setDraftRect({ x: e.clientX, y: e.clientY, width: 0, height: 0 });
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    const x = Math.min(dragStart.x, e.clientX);
    const y = Math.min(dragStart.y, e.clientY);
    const width = Math.abs(e.clientX - dragStart.x);
    const height = Math.abs(e.clientY - dragStart.y);
    setDraftRect({ x, y, width, height });
  };

  const handlePointerUp = () => {
    if (!dragStart || !draftRect) return;
    setDragStart(null);
    if (draftRect.width < 12 && draftRect.height < 12) {
      // Treat tiny click as a small point-box around the click
      const pointRect: DrawnRect = {
        x: Math.max(0, draftRect.x - 16),
        y: Math.max(0, draftRect.y - 16),
        width: 32,
        height: 32,
      };
      setDraftRect(pointRect);
      setDetected(detectContextUnderRect(pointRect));
      return;
    }
    setDetected(detectContextUnderRect(draftRect));
  };

  const submit = async (immediate: boolean) => {
    if (!detected || !body.trim()) return;
    setSending(true);
    setError(null);
    try {
      const target: CommentTarget = {
        kind: targetMode === "self-dev" ? "ui-element" : "screen-region",
        id: `region-${Date.now().toString(36)}`,
        label: detected.label,
        selector: detected.selector,
        region: detected.metadata,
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
          uiFrozen: true,
          urlPath: window.location.pathname,
          ...(detected.metadata.textExcerpt
            ? { targetExcerpt: detected.metadata.textExcerpt }
            : {}),
          viewport: { width: window.innerWidth, height: window.innerHeight },
        },
      });
      onSubmitted?.(targetMode);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  const activeRect = detected?.rect ?? draftRect;
  const popoverTop = activeRect
    ? Math.min(window.innerHeight - 280, Math.max(60, activeRect.y + activeRect.height + 10))
    : 80;
  const popoverLeft = activeRect
    ? Math.min(window.innerWidth - 380, Math.max(16, activeRect.x))
    : 16;

  return (
    <div
      data-region-overlay
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className={`fixed inset-0 z-50 ${detected ? "cursor-default" : "cursor-crosshair"}`}
      style={{ backgroundColor: "rgba(0, 0, 0, 0.14)" }}
    >
      <div
        data-region-popover
        className="at-surface fixed top-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 border px-4 py-2 text-xs"
      >
        <SquareDashedMousePointer className="h-4 w-4" style={{ color: "var(--accent-bg)" }} />
        <span className="font-semibold">
          {detected
            ? "Area captured — add your comment"
            : "UI frozen — drag to draw a rectangle over any area (Esc to cancel)"}
        </span>
        {detected && (
          <button
            type="button"
            onClick={() => {
              setDetected(null);
              setDraftRect(null);
            }}
            className="at-btn-secondary inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold"
          >
            <RotateCcw className="h-3 w-3" />
            Redraw
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="at-text-muted p-0.5 hover:opacity-70"
          aria-label="Cancel area selection"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {activeRect && (
        <div
          className="pointer-events-none fixed border-2"
          style={{
            left: activeRect.x,
            top: activeRect.y,
            width: activeRect.width,
            height: activeRect.height,
            borderColor: "var(--accent-bg)",
            backgroundColor: "color-mix(in srgb, var(--accent-bg) 14%, transparent)",
          }}
        />
      )}

      {detected && (
        <div
          data-region-popover
          className="at-surface fixed z-50 w-96 border p-4"
          style={{
            top: popoverTop,
            left: popoverLeft,
            borderColor: "var(--accent-bg)",
          }}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-bold">{detected.label}</span>
            <span className="at-text-muted font-mono text-[10px]">
              {detected.metadata.width}×{detected.metadata.height}
            </span>
          </div>

          {detected.metadata.matchedComponents.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1">
              {detected.metadata.matchedComponents.map((comp) => (
                <span
                  key={comp}
                  className="at-subtle border px-1.5 py-0.5 font-mono text-[10px]"
                >
                  {comp}
                </span>
              ))}
            </div>
          )}

          {detected.metadata.textExcerpt && (
            <p className="at-subtle at-text-support mb-2 line-clamp-2 border px-2 py-1 text-[11px]">
              {detected.metadata.textExcerpt}
            </p>
          )}

          {selfDev && (
            <div className="mb-2 flex items-center gap-2 text-[11px]">
              <span className="at-text-support">Route to:</span>
              <button
                type="button"
                onClick={() => setTargetMode("workspace")}
                className={`px-2 py-0.5 font-semibold ${
                  targetMode === "workspace" ? "at-btn-primary" : "at-btn-secondary"
                }`}
              >
                Project Agent
              </button>
              <button
                type="button"
                onClick={() => setTargetMode("self-dev")}
                className={`px-2 py-0.5 font-semibold ${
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
            placeholder="Comment on this selected area…"
            className="at-input w-full p-2 text-sm"
          />

          {error && (
            <p
              className="mt-2 border px-2 py-1 text-[11px]"
              style={{
                backgroundColor: "var(--danger-subtle)",
                color: "var(--danger-text)",
              }}
            >
              {error}
            </p>
          )}

          <div className="mt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={sending || !body.trim()}
              onClick={() => void submit(false)}
              className="at-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              <ListPlus className="h-3.5 w-3.5" />
              Add to Queue
            </button>
            <button
              type="button"
              disabled={sending || !body.trim()}
              onClick={() => void submit(true)}
              className="at-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              Send Now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
