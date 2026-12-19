import { Maximize2, Minimize2, ZoomIn, ZoomOut } from "lucide-react";
import mermaid from "mermaid";
import { useEffect, useId, useRef, useState } from "react";
import type { Comment, CommentTarget, Diagram, DiagramNode } from "../../../../model/index.ts";

interface DiagramCanvasProps {
  readonly diagram: Diagram;
  readonly comments: readonly Comment[];
  readonly onSelectTarget: (target: CommentTarget) => void;
}

function isDarkModeActive(): boolean {
  const explicit = document.documentElement.dataset.theme;
  if (explicit === "dark") return true;
  if (explicit === "light") return false;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

const TONE_CLASSES: Record<
  string,
  { fill: string; stroke: string; text: string; regionFill: string }
> = {
  neutral: {
    fill: "var(--bg-surface)",
    stroke: "var(--border-default)",
    text: "var(--text-default)",
    regionFill: "var(--bg-surface)",
  },
  accent: {
    fill: "var(--accent-subtle)",
    stroke: "var(--accent-bg)",
    text: "var(--accent-text)",
    regionFill: "var(--accent-subtle)",
  },
  success: {
    fill: "var(--positive-subtle)",
    stroke: "var(--positive-text)",
    text: "var(--positive-text)",
    regionFill: "var(--positive-subtle)",
  },
  warning: {
    fill: "var(--warn-subtle)",
    stroke: "var(--warn-border)",
    text: "var(--warn-text)",
    regionFill: "var(--warn-subtle)",
  },
};

function nodeCenter(node: DiagramNode): { x: number; y: number } {
  return { x: node.x + node.width / 2, y: node.y + node.height / 2 };
}

/**
 * Intersect the ray from `node`'s center toward `target` with `node`'s rectangle border,
 * optionally pulling back by `pad` pixels so arrowheads land cleanly at the box edge.
 */
function rectBorderPoint(
  node: DiagramNode,
  target: { x: number; y: number },
  pad = 0,
): { x: number; y: number } {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  const dx = target.x - cx;
  const dy = target.y - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };

  const hw = node.width / 2 + pad;
  const hh = node.height / 2 + pad;
  const tx = dx !== 0 ? hw / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const ty = dy !== 0 ? hh / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const t = Math.min(tx, ty);
  return { x: cx + dx * t, y: cy + dy * t };
}

export function DiagramCanvas({ diagram, comments, onSelectTarget }: DiagramCanvasProps) {
  const [zoom, setZoom] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const mermaidRef = useRef<HTMLDivElement>(null);
  const mermaidId = useId().replace(/:/g, "");

  useEffect(() => {
    if (diagram.kind !== "mermaid" || !diagram.mermaidSource || !mermaidRef.current) return;
    let cancelled = false;
    const dark = isDarkModeActive();
    mermaid.initialize({
      startOnLoad: false,
      theme: dark ? "dark" : "neutral",
      fontSize: 15,
      flowchart: { useMaxWidth: true, padding: 14, nodeSpacing: 40, rankSpacing: 44 },
      sequence: { useMaxWidth: true, actorFontSize: 14, messageFontSize: 14, noteFontSize: 13 },
    });
    void mermaid
      .render(`m-${mermaidId}-${Date.now()}`, diagram.mermaidSource.trim())
      .then(({ svg }) => {
        if (!cancelled && mermaidRef.current) {
          mermaidRef.current.innerHTML = svg;
          const svgEl = mermaidRef.current.querySelector("svg");
          if (svgEl) {
            svgEl.removeAttribute("style");
            svgEl.style.width = "100%";
            svgEl.style.height = "auto";
          }
        }
      });
    return () => {
      cancelled = true;
    };
  }, [diagram.kind, diagram.mermaidSource, mermaidId, expanded]);

  const countFor = (id: string) =>
    comments.filter((c) => c.target.id === `${diagram.id}:${id}` || c.target.id === id).length;

  const select = (
    kind: "diagram" | "diagram-node" | "diagram-edge" | "diagram-region",
    id: string,
    label: string,
  ) => {
    setSelectedId(id);
    onSelectTarget({ kind, id: `${diagram.id}:${id}`, label: `${diagram.title} → ${label}` });
  };

  return (
    <div
      className={`at-surface border ${
        expanded ? "fixed inset-6 z-40 flex flex-col" : ""
      }`}
      data-atelier-component="diagram-card"
    >
      <div className="at-border-subtle flex items-center justify-between border-b px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold">{diagram.title}</h3>
          <p className="at-text-support text-xs">{diagram.description}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
            className="at-btn-secondary p-1.5"
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="at-text-support w-11 text-center font-mono text-xs font-medium">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
            className="at-btn-secondary p-1.5"
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="at-btn-secondary p-1.5"
            title={expanded ? "Collapse" : "Expand"}
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      <div className={`at-subtle overflow-auto p-4 ${expanded ? "min-h-0 flex-1" : ""}`}>
        {diagram.kind === "svg-declarative" && diagram.svgSpec ? (
          <div
            style={{
              width: `${Math.round(zoom * 100)}%`,
              minWidth: "100%",
            }}
          >
            <svg
              viewBox={`-16 -16 ${diagram.svgSpec.viewBox.width + 32} ${diagram.svgSpec.viewBox.height + 32}`}
              className="block h-auto w-full select-none"
            >
              <defs>
                <marker
                  id={`arrow-${diagram.id}`}
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="var(--text-muted)" />
                </marker>
                <marker
                  id={`arrow-selected-${diagram.id}`}
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="var(--accent-bg)" />
                </marker>
              </defs>

              {diagram.svgSpec.regions.map((reg) => {
                const tone = TONE_CLASSES[reg.tone ?? "neutral"] ?? TONE_CLASSES.neutral!;
                const isSelected = selectedId === reg.id;
                const pinCount = countFor(reg.id);
                return (
                  <g
                    key={reg.id}
                    data-id={reg.id}
                    onClick={() => select("diagram-region", reg.id, reg.label)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={reg.x}
                      y={reg.y}
                      width={reg.width}
                      height={reg.height}
                      fill={tone.regionFill}
                      fillOpacity={0.35}
                      stroke={isSelected ? "var(--accent-bg)" : tone.stroke}
                      strokeWidth={isSelected ? 2 : 1.25}
                      strokeDasharray="6 4"
                    />
                    <clipPath id={`clip-${diagram.id}-${reg.id}`}>
                      <rect x={reg.x + 8} y={reg.y} width={Math.max(24, reg.width - 24)} height={28} />
                    </clipPath>
                    <text
                      x={reg.x + 12}
                      y={reg.y + 20}
                      fill={tone.text}
                      fontSize={11}
                      fontWeight={700}
                      letterSpacing="0.02em"
                      clipPath={`url(#clip-${diagram.id}-${reg.id})`}
                    >
                      {reg.label}
                    </text>
                    {pinCount > 0 && (
                      <g transform={`translate(${reg.x + reg.width - 14}, ${reg.y + 14})`}>
                        <rect x={-10} y={-9} width={20} height={18} fill="var(--accent-bg)" />
                        <text textAnchor="middle" y={4} fill="#ffffff" fontSize={10} fontWeight={700}>
                          {pinCount}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {diagram.svgSpec.nodes.map((node) => {
                const tone = TONE_CLASSES[node.tone ?? "neutral"] ?? TONE_CLASSES.neutral!;
                const isSelected = selectedId === node.id;
                const pinCount = countFor(node.id);
                const centerY = node.y + node.height / 2;
                return (
                  <g
                    key={node.id}
                    data-id={node.id}
                    onClick={() => select("diagram-node", node.id, node.label)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={node.x}
                      y={node.y}
                      width={node.width}
                      height={node.height}
                      fill={tone.fill}
                      stroke={isSelected ? "var(--accent-bg)" : tone.stroke}
                      strokeWidth={isSelected ? 2.25 : 1.5}
                    />
                    <text
                      x={node.x + node.width / 2}
                      y={node.subtitle ? centerY - 4 : centerY + 4}
                      textAnchor="middle"
                      fill={tone.text}
                      fontSize={13}
                      fontWeight={600}
                    >
                      {node.label}
                    </text>
                    {node.subtitle && (
                      <text
                        x={node.x + node.width / 2}
                        y={centerY + 14}
                        textAnchor="middle"
                        fill="var(--text-support)"
                        fontSize={11}
                      >
                        {node.subtitle}
                      </text>
                    )}
                    {pinCount > 0 && (
                      <g transform={`translate(${node.x + node.width - 6}, ${node.y + 6})`}>
                        <rect x={-10} y={-9} width={20} height={18} fill="var(--accent-bg)" />
                        <text textAnchor="middle" y={4} fill="#ffffff" fontSize={10} fontWeight={700}>
                          {pinCount}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {diagram.svgSpec.edges.map((edge) => {
                const fromNode = diagram.svgSpec?.nodes.find((n) => n.id === edge.from);
                const toNode = diagram.svgSpec?.nodes.find((n) => n.id === edge.to);
                if (!fromNode || !toNode) return null;
                const fromCenter = nodeCenter(fromNode);
                const toCenter = nodeCenter(toNode);
                const a = rectBorderPoint(fromNode, toCenter, 1);
                const b = rectBorderPoint(toNode, fromCenter, 3);
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const isMostlyVertical = Math.abs(dy) > Math.abs(dx) * 1.4;
                const midX = (a.x + b.x) / 2;
                const midY = (a.y + b.y) / 2;
                const isSelected = selectedId === edge.id;
                const labelText = edge.label ?? "";
                const labelWidth = Math.max(36, labelText.length * 6.2 + 12);
                const labelX = isMostlyVertical ? midX + labelWidth / 2 + 8 : midX;
                const labelY = isMostlyVertical ? midY - 2 : midY;
                return (
                  <g
                    key={edge.id}
                    data-id={edge.id}
                    onClick={() =>
                      select("diagram-edge", edge.id, edge.label ?? `${edge.from} → ${edge.to}`)
                    }
                    className="cursor-pointer"
                  >
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="transparent"
                      strokeWidth={12}
                    />
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={isSelected ? "var(--accent-bg)" : "var(--text-muted)"}
                      strokeWidth={isSelected ? 2.5 : 1.6}
                      strokeDasharray={edge.dashed ? "5 4" : undefined}
                      markerEnd={`url(#${isSelected ? "arrow-selected" : "arrow"}-${diagram.id})`}
                    />
                    {labelText && (
                      <g transform={`translate(${labelX}, ${labelY})`}>
                        <rect
                          x={-labelWidth / 2}
                          y={-9}
                          width={labelWidth}
                          height={18}
                          fill="var(--bg-page)"
                          stroke="var(--border-subtle)"
                          strokeWidth={1}
                        />
                        <text
                          textAnchor="middle"
                          y={3.5}
                          fill="var(--text-support)"
                          fontSize={10}
                          fontWeight={500}
                        >
                          {labelText}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        ) : (
          <div
            style={{
              width: `${Math.round(zoom * 100)}%`,
              minWidth: "100%",
            }}
          >
            <div
              ref={mermaidRef}
              onClick={() => select("diagram", diagram.id, diagram.title)}
              className="cursor-pointer"
            />
          </div>
        )}
      </div>
    </div>
  );
}
