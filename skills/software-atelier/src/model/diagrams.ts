import type { PhaseId } from "./workspace.ts";

export type DiagramKind = "svg-declarative" | "mermaid";

export interface DiagramRegion {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly tone?: "neutral" | "accent" | "warning" | "success";
}

export interface DiagramNode {
  readonly id: string;
  readonly label: string;
  readonly subtitle?: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly tone?: "neutral" | "accent" | "warning" | "success";
}

export interface DiagramEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly label?: string;
  readonly dashed?: boolean;
}

export interface DeclarativeSvgSpec {
  readonly viewBox: { readonly width: number; readonly height: number };
  readonly regions: readonly DiagramRegion[];
  readonly nodes: readonly DiagramNode[];
  readonly edges: readonly DiagramEdge[];
}

export interface Diagram {
  readonly id: string;
  readonly phase: PhaseId;
  readonly title: string;
  readonly description: string;
  readonly kind: DiagramKind;
  readonly svgSpec?: DeclarativeSvgSpec;
  readonly mermaidSource?: string;
  readonly updatedAt: string;
}
