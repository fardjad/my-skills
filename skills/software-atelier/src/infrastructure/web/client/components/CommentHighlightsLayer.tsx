import { useEffect, useRef, useState } from "react";
import type { Comment, CommentTarget } from "../../../../model/index.ts";

interface SpotlightBox {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
  readonly label: string;
  readonly tone: "accent" | "warn";
}

interface CommentHighlightsLayerProps {
  readonly comments: readonly Comment[];
  readonly activeCommentId: string | null;
  readonly hoveredCommentId: string | null;
  readonly selectedTarget: CommentTarget | null;
  readonly viewKey: string;
  readonly onClickMark: (commentId: string) => void;
}

function unwrapAllCommentMarks(container: Element): void {
  const marks = container.querySelectorAll("mark[data-comment-id]");
  for (const mark of marks) {
    const parent = mark.parentNode;
    if (!parent) continue;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
    parent.normalize();
  }
}

function wrapQuoteInContainer(
  container: Element,
  comment: Comment,
  isActive: boolean,
): boolean {
  const quote = comment.target.textSelection?.quote?.trim();
  if (!quote || quote.length < 2) return false;

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (
        parent.closest(
          "mark[data-comment-id], input, textarea, select, button, script, style",
        )
      ) {
        return NodeFilter.FILTER_REJECT;
      }
      return node.textContent && node.textContent.trim().length > 0
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT;
    },
  });

  const nodes: Text[] = [];
  let n = walker.nextNode();
  while (n) {
    nodes.push(n as Text);
    n = walker.nextNode();
  }

  // First try exact match inside a single text node (handles 95% of selections cleanly)
  for (const textNode of nodes) {
    const val = textNode.nodeValue ?? "";
    const idx = val.indexOf(quote);
    if (idx !== -1) {
      const range = document.createRange();
      range.setStart(textNode, idx);
      range.setEnd(textNode, idx + quote.length);
      const mark = document.createElement("mark");
      mark.className = `at-comment-mark${isActive ? " at-comment-mark-active" : ""}`;
      mark.dataset.commentId = comment.id;
      mark.title = `Comment (${comment.status}): ${comment.body}`;
      try {
        range.surroundContents(mark);
        return true;
      } catch {
        return false;
      }
    }
  }

  // Fallback: match a shorter distinctive prefix of the quote (handles selections crossing inline `<code>` / `<strong>`)
  const shortNeedle = quote.slice(0, Math.min(36, quote.length)).trim();
  if (shortNeedle.length >= 4) {
    for (const textNode of nodes) {
      const val = textNode.nodeValue ?? "";
      const idx = val.indexOf(shortNeedle);
      if (idx !== -1) {
        const range = document.createRange();
        range.setStart(textNode, idx);
        range.setEnd(textNode, idx + shortNeedle.length);
        const mark = document.createElement("mark");
        mark.className = `at-comment-mark${isActive ? " at-comment-mark-active" : ""}`;
        mark.dataset.commentId = comment.id;
        mark.title = `Comment (${comment.status}): ${comment.body}`;
        try {
          range.surroundContents(mark);
          return true;
        } catch {
          return false;
        }
      }
    }
  }

  return false;
}

export function resolveTargetElement(target: CommentTarget): Element | null {
  if (target.kind === "page") {
    return document.getElementById(`page-${target.id}`);
  }
  if (target.kind === "section") {
    const [slug, headingText] = target.id.split("#");
    if (slug && headingText) {
      const pageEl = document.getElementById(`page-${slug}`);
      if (pageEl) {
        const sections = Array.from(pageEl.querySelectorAll<HTMLElement>("[id^='" + slug + "-h-']"));
        const found = sections.find((s) => {
          const h = s.querySelector("h1, h2, h3, h4");
          return h?.textContent?.trim() === headingText.trim();
        });
        if (found) return found;
      }
    }
  }
  if (target.kind === "diagram") {
    return document.getElementById(`diagram-${target.id}`);
  }
  if (
    target.kind === "diagram-node" ||
    target.kind === "diagram-edge" ||
    target.kind === "diagram-region"
  ) {
    const safeId = CSS.escape(target.id);
    return document.querySelector(`svg [data-id="${safeId}"]`);
  }
  if (target.kind === "decision") {
    return document.getElementById(`decision-${target.id}`);
  }
  if (target.kind === "glossary-term") {
    return document.getElementById(`term-${target.id}`);
  }
  if (target.kind === "question") {
    return document.getElementById(`question-${target.id}`);
  }
  if (target.selector) {
    try {
      return document.querySelector(target.selector);
    } catch {
      return null;
    }
  }
  return null;
}

export function CommentHighlightsLayer({
  comments,
  activeCommentId,
  hoveredCommentId,
  selectedTarget,
  viewKey,
  onClickMark,
}: CommentHighlightsLayerProps) {
  const [spotlight, setSpotlight] = useState<SpotlightBox | null>(null);
  const onClickMarkRef = useRef(onClickMark);
  onClickMarkRef.current = onClickMark;
  const focusedId = hoveredCommentId ?? activeCommentId;

  // 1. Decorate active text-selection comments directly inside <main> as clickable <mark> highlights
  useEffect(() => {
    const main = document.querySelector("main");
    if (!main) return;

    unwrapAllCommentMarks(main);

    const openTextComments = comments.filter(
      (c) => c.status !== "resolved" && c.target.kind === "text-selection",
    );

    for (const c of openTextComments) {
      const scope = c.target.textSelection?.pageSlug
        ? (document.getElementById(`page-${c.target.textSelection.pageSlug}`) ?? main)
        : main;
      wrapQuoteInContainer(scope, c, c.id === focusedId);
    }

    const handleClick = (e: Event) => {
      const target = e.target as HTMLElement | null;
      const mark = target?.closest<HTMLElement>("mark[data-comment-id]");
      if (mark?.dataset.commentId) {
        e.stopPropagation();
        onClickMarkRef.current(mark.dataset.commentId);
      }
    };

    main.addEventListener("click", handleClick);
    return () => {
      main.removeEventListener("click", handleClick);
      unwrapAllCommentMarks(main);
    };
  }, [comments, focusedId, viewKey]);

  // 2. Render a crisp sharp-corner spotlight box for either the focused comment OR the currently selected composer target
  useEffect(() => {
    const computeSpotlight = () => {
      if (focusedId) {
        const c = comments.find((x) => x.id === focusedId);
        if (c) {
          if (c.target.kind === "text-selection") {
            const mark = document.querySelector<HTMLElement>(
              `mark[data-comment-id="${CSS.escape(c.id)}"]`,
            );
            if (mark) {
              const r = mark.getBoundingClientRect();
              if (r.width > 0 && r.height > 0) {
                setSpotlight({
                  top: r.top - 3,
                  left: r.left - 3,
                  width: r.width + 6,
                  height: r.height + 6,
                  label: `Comment (${c.status})`,
                  tone: "accent",
                });
                return;
              }
            }
          }
          if (c.target.region) {
            const reg = c.target.region;
            setSpotlight({
              top: reg.y,
              left: reg.x,
              width: reg.width,
              height: reg.height,
              label: c.target.label ?? "Captured Area",
              tone: "accent",
            });
            return;
          }
          const el = resolveTargetElement(c.target);
          if (el) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) {
              setSpotlight({
                top: r.top - 2,
                left: r.left - 2,
                width: r.width + 4,
                height: r.height + 4,
                label: c.target.label ?? c.target.id,
                tone: "accent",
              });
              return;
            }
          }
        }
      }

      if (selectedTarget) {
        const el = resolveTargetElement(selectedTarget);
        if (el) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            setSpotlight({
              top: r.top - 2,
              left: r.left - 2,
              width: r.width + 4,
              height: r.height + 4,
              label: `Commenting on: ${selectedTarget.label ?? selectedTarget.id}`,
              tone: "warn",
            });
            return;
          }
        }
      }

      setSpotlight(null);
    };

    computeSpotlight();
    window.addEventListener("scroll", computeSpotlight, true);
    window.addEventListener("resize", computeSpotlight);
    return () => {
      window.removeEventListener("scroll", computeSpotlight, true);
      window.removeEventListener("resize", computeSpotlight);
    };
  }, [comments, focusedId, selectedTarget, viewKey]);

  if (!spotlight) return null;

  const borderColor =
    spotlight.tone === "accent" ? "var(--accent-bg)" : "var(--warn-border)";
  const bgColor =
    spotlight.tone === "accent"
      ? "color-mix(in srgb, var(--accent-bg) 10%, transparent)"
      : "color-mix(in srgb, var(--warn-border) 10%, transparent)";
  const badgeBg =
    spotlight.tone === "accent" ? "var(--accent-bg)" : "var(--warn-border)";

  return (
    <div
      data-comment-spotlight
      style={{
        top: spotlight.top,
        left: spotlight.left,
        width: spotlight.width,
        height: spotlight.height,
        borderColor,
        backgroundColor: bgColor,
      }}
      className="pointer-events-none fixed z-30 border-2 transition-all duration-100"
    >
      <span
        style={{ backgroundColor: badgeBg }}
        className="absolute -top-5 left-0 max-w-xs truncate px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white"
      >
        {spotlight.label}
      </span>
    </div>
  );
}
