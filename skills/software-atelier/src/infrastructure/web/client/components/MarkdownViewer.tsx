import { Maximize2, Minimize2, ZoomIn, ZoomOut } from "lucide-react";
import mermaid from "mermaid";
import { useEffect, useId, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import type { Comment, CommentTarget, Diagram } from "../../../../model/index.ts";
import { DiagramCanvas } from "./DiagramCanvas.tsx";

function isDarkModeActive(): boolean {
  const explicit = document.documentElement.dataset.theme;
  if (explicit === "dark") return true;
  if (explicit === "light") return false;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

function InlineMermaidBlock({ source }: { readonly source: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const reactId = useId().replace(/:/g, "");

  useEffect(() => {
    let cancelled = false;
    setError(null);
    const dark = isDarkModeActive();
    mermaid.initialize({
      startOnLoad: false,
      theme: dark ? "dark" : "neutral",
      fontSize: 15,
      flowchart: { useMaxWidth: true, padding: 14, nodeSpacing: 40, rankSpacing: 44 },
      sequence: { useMaxWidth: true, actorFontSize: 14, messageFontSize: 14, noteFontSize: 13 },
    });
    void mermaid
      .render(`md-m-${reactId}-${Date.now()}`, source.trim())
      .then(({ svg }) => {
        if (!cancelled && containerRef.current) {
          containerRef.current.innerHTML = svg;
          const svgEl = containerRef.current.querySelector("svg");
          if (svgEl) {
            svgEl.removeAttribute("style");
            svgEl.style.width = "100%";
            svgEl.style.height = "auto";
            svgEl.style.minHeight = "180px";
          }
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [source, reactId, expanded]);

  if (error) {
    return (
      <div className="at-subtle my-4 border p-3 text-xs">
        <div className="mb-1 font-mono text-[10px]" style={{ color: "var(--danger-text)" }}>
          Mermaid render error: {error}
        </div>
        <pre className="overflow-x-auto font-mono text-xs">{source}</pre>
      </div>
    );
  }

  return (
    <div
      data-atelier-component="inline-mermaid"
      className={`at-subtle border ${
        expanded ? "fixed inset-6 z-50 flex flex-col p-5" : "my-4"
      }`}
    >
      <div className="at-border-subtle flex items-center justify-between border-b px-3 py-1.5 text-[11px]">
        <span className="at-text-muted font-mono text-[10px] uppercase">Diagram</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
            className="at-btn-secondary p-1"
            title="Zoom out"
          >
            <ZoomOut className="h-3 w-3" />
          </button>
          <span className="at-text-muted w-10 text-center font-mono text-[10px]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
            className="at-btn-secondary p-1"
            title="Zoom in"
          >
            <ZoomIn className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="at-btn-secondary p-1"
            title={expanded ? "Close fullscreen" : "Expand fullscreen"}
          >
            {expanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
          </button>
        </div>
      </div>
      <div className={`overflow-auto p-4 ${expanded ? "min-h-0 flex-1" : ""}`}>
        <div
          ref={containerRef}
          style={{
            width: `${Math.round(zoom * 100)}%`,
            minWidth: "100%",
          }}
        />
      </div>
    </div>
  );
}

const MARKDOWN_COMPONENTS: Components = {
  h1: ({ children }) => (
    <h1 className="mt-5 mb-2.5 text-lg font-bold tracking-tight">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="mt-5 mb-2 text-base font-bold tracking-tight">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="mt-4 mb-1.5 text-[15px] font-semibold">{children}</h3>
  ),
  h4: ({ children }) => (
    <h4 className="mt-3 mb-1 text-xs font-semibold uppercase tracking-wide">
      {children}
    </h4>
  ),
  p: ({ children }) => (
    <p className="at-text-support my-3 text-[15px] leading-[1.72]">{children}</p>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold" style={{ color: "var(--text-default)" }}>
      {children}
    </strong>
  ),
  em: ({ children }) => <em className="italic">{children}</em>,
  del: ({ children }) => <del className="line-through opacity-75">{children}</del>,
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="underline hover:opacity-80"
      style={{ color: "var(--accent-text)" }}
    >
      {children}
    </a>
  ),
  ul: ({ children }) => (
    <ul className="at-text-support my-3 list-disc space-y-1.5 pl-5 text-[15px] leading-[1.7] [&_ol]:my-1.5 [&_ul]:my-1.5 [&_ul]:list-[circle] [&_ul_ul]:list-[square]">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="at-text-support my-3 list-decimal space-y-1.5 pl-5 text-[15px] leading-[1.7] [&_ol]:my-1.5 [&_ul]:my-1.5 [&_ul]:list-[circle]">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="pl-1 [&>p]:my-1">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote
      className="at-subtle at-text-support my-4 border-l-2 px-4 py-2.5 text-[15px] leading-[1.7] italic"
      style={{ borderLeftColor: "var(--accent-bg)" }}
    >
      {children}
    </blockquote>
  ),
  hr: () => <hr className="at-border-subtle my-5 border-t" />,
  code: ({ className, children }) => {
    const isMermaid = Boolean(className && /\blanguage-mermaid\b/.test(className));
    if (isMermaid) {
      return <InlineMermaidBlock source={String(children)} />;
    }
    const isBlock = Boolean(className && /(?:language-|hljs)/.test(className));
    if (isBlock) {
      return (
        <code className={`hljs font-mono text-[13px] leading-relaxed ${className ?? ""}`}>
          {children}
        </code>
      );
    }
    return (
      <code
        className="at-subtle border px-1.5 py-0.5 font-mono text-[13px]"
        style={{ color: "var(--text-default)" }}
      >
        {children}
      </code>
    );
  },
  pre: ({ children }) => {
    const child = children as { props?: { className?: string; children?: unknown } } | null;
    if (child?.props?.className && /\blanguage-mermaid\b/.test(child.props.className)) {
      return <InlineMermaidBlock source={String(child.props.children ?? "")} />;
    }
    return (
      <pre className="at-subtle my-4 overflow-x-auto border p-4 font-mono text-[13px] leading-relaxed">
        {children}
      </pre>
    );
  },
  table: ({ children }) => (
    <div className="my-4 overflow-x-auto">
      <table className="at-border w-full border-collapse border text-left text-[13px] leading-relaxed">
        {children}
      </table>
    </div>
  ),
  thead: ({ children }) => <thead className="at-subtle">{children}</thead>,
  tbody: ({ children }) => <tbody>{children}</tbody>,
  tr: ({ children }) => <tr className="at-border-subtle border-b">{children}</tr>,
  th: ({ children }) => (
    <th className="at-border border px-3 py-2 font-semibold">{children}</th>
  ),
  td: ({ children }) => (
    <td className="at-border at-text-support border px-3 py-2 align-top">
      {children}
    </td>
  ),
  input: ({ type, checked, ...rest }) => {
    if (type === "checkbox") {
      return (
        <input
          type="checkbox"
          checked={Boolean(checked)}
          readOnly
          className="mr-1.5 align-middle"
          {...rest}
        />
      );
    }
    return <input type={type} {...rest} />;
  },
};

interface MarkdownViewerProps {
  readonly content: string;
  readonly inline?: boolean;
  readonly diagrams?: readonly Diagram[];
  readonly comments?: readonly Comment[];
  readonly onSelectTarget?: (target: CommentTarget) => void;
  readonly onNavigatePage?: (slug: string) => void;
}

const DIAGRAM_EMBED_RE = /^\[\[diagram:([a-zA-Z0-9._-]+)\]\]$/;

function splitDiagramEmbeds(
  content: string,
): readonly (
  | { readonly kind: "md"; readonly text: string }
  | { readonly kind: "diagram"; readonly id: string }
)[] {
  const segments: (
    | { readonly kind: "md"; readonly text: string }
    | { readonly kind: "diagram"; readonly id: string }
  )[] = [];
  const lines = content.split("\n");
  let buf: string[] = [];
  let inFence = false;

  const flush = () => {
    const text = buf.join("\n").trim();
    if (text) segments.push({ kind: "md", text });
    buf = [];
  };

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      buf.push(line);
      continue;
    }
    const match = !inFence ? line.trim().match(DIAGRAM_EMBED_RE) : null;
    if (match?.[1]) {
      flush();
      segments.push({ kind: "diagram", id: match[1] });
    } else {
      buf.push(line);
    }
  }
  flush();
  return segments;
}

export function MarkdownViewer({
  content,
  inline = false,
  diagrams = [],
  comments = [],
  onSelectTarget,
  onNavigatePage,
}: MarkdownViewerProps) {
  const components: Components = onNavigatePage
    ? {
        ...MARKDOWN_COMPONENTS,
        a: ({ href, children }) => {
          const pageMatch = href?.match(/^(?:page:|#page:)([a-zA-Z0-9._-]+)$/);
          if (pageMatch?.[1]) {
            const targetSlug = pageMatch[1];
            return (
              <button
                type="button"
                onClick={() => onNavigatePage(targetSlug)}
                className="inline cursor-pointer text-left font-medium underline hover:opacity-80"
                style={{ color: "var(--accent-text)" }}
              >
                {children}
              </button>
            );
          }
          return (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="underline hover:opacity-80"
              style={{ color: "var(--accent-text)" }}
            >
              {children}
            </a>
          );
        },
      }
    : MARKDOWN_COMPONENTS;

  if (inline) {
    // Prevent headings like "1. Foo" or "- Foo" from being parsed as indented <ol>/<ul> lists.
    const safeInline = content.replace(/^(\s*\d+)\.(\s+)/, "$1\\.$2");
    return (
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          ...MARKDOWN_COMPONENTS,
          p: ({ children }) => <span>{children}</span>,
          ol: ({ children }) => <span>{children}</span>,
          ul: ({ children }) => <span>{children}</span>,
          li: ({ children }) => <span>{children}</span>,
        }}
      >
        {safeInline}
      </ReactMarkdown>
    );
  }

  const segments = splitDiagramEmbeds(content);
  return (
    <div className="at-markdown" data-atelier-component="markdown-viewer">
      {segments.map((seg, idx) => {
        if (seg.kind === "diagram") {
          const found = diagrams.find((d) => d.id === seg.id);
          if (!found) {
            return (
              <div
                key={`diag-missing-${seg.id}-${idx}`}
                className="at-subtle at-text-muted my-3 border px-3 py-2 font-mono text-xs"
              >
                Embedded diagram not found: <code>{seg.id}</code>
              </div>
            );
          }
          return (
            <div key={`diag-${seg.id}-${idx}`} className="my-3">
              <DiagramCanvas
                diagram={found}
                comments={comments}
                onSelectTarget={onSelectTarget ?? (() => {})}
              />
            </div>
          );
        }
        return (
          <ReactMarkdown
            key={`md-${idx}`}
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
            urlTransform={(url) =>
              /^(?:page:|#page:)[a-zA-Z0-9._-]+$/.test(url) ? url : url
            }
            components={components}
          >
            {seg.text}
          </ReactMarkdown>
        );
      })}
    </div>
  );
}
