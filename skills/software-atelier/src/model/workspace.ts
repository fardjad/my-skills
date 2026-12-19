import type { DocumentType } from "./templates.ts";

export const ALL_PHASES = [
  "discover",
  "discuss",
  "model",
  "plan",
  "report",
] as const;

export type PhaseId = (typeof ALL_PHASES)[number];

export const DEFAULT_ENABLED_PHASES: readonly PhaseId[] = ["discover", "plan"];

export interface PhaseMeta {
  readonly id: PhaseId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
}

export const PHASE_CATALOG: Record<PhaseId, PhaseMeta> = {
  discover: {
    id: "discover",
    label: "1. Discover",
    shortLabel: "Discover",
    description: "Sources, constraints, codebase reality, and hypothesis measures.",
  },
  discuss: {
    id: "discuss",
    label: "2. Discuss & Decide",
    shortLabel: "Discuss",
    description: "Ambiguities, grilling, tradeoffs, and living verdicts.",
  },
  model: {
    id: "model",
    label: "3. Model & Design",
    shortLabel: "Model",
    description: "Ubiquitous language, invariants, interactive diagrams, ports.",
  },
  plan: {
    id: "plan",
    label: "4. Plan",
    shortLabel: "Plan",
    description: "Executable specification with invariants, constraints, and checks.",
  },
  report: {
    id: "report",
    label: "5. Report & Iterate",
    shortLabel: "Report",
    description: "Post-build report, verification status, blockers, and machinery fixes.",
  },
};

export interface WorkspaceConfig {
  readonly id: string;
  readonly title: string;
  readonly goal: string;
  readonly playbookId: string;
  readonly enabledPhases: readonly PhaseId[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface InitiativeSummary {
  readonly id: string;
  readonly title: string;
  readonly goal: string;
  readonly playbookId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type DocumentStatus = "seed" | "draft" | "review" | "approved" | "stale";

export interface PageDocument {
  readonly slug: string;
  readonly phase: PhaseId;
  readonly docType: DocumentType;
  readonly status: DocumentStatus;
  readonly order: number;
  readonly parentSlug?: string;
  readonly dependsOn?: readonly string[];
  readonly title: string;
  readonly summary: string;
  readonly guidance?: string;
  readonly body: string;
  readonly updatedAt: string;
}

export interface SourceAttachment {
  readonly id: string;
  readonly name: string;
  readonly mimeType: string;
  readonly size: number;
  readonly dataUrl: string;
}

export interface DiscoverySource {
  readonly id: string;
  readonly title: string;
  readonly kind: "note" | "link" | "upload" | "agent-fetch" | "hypothesis";
  readonly content: string;
  readonly url?: string;
  readonly attachments?: readonly SourceAttachment[];
  readonly addedAt: string;
}

export interface GlossaryTerm {
  readonly id: string;
  readonly area: string;
  readonly term: string;
  readonly definition: string;
  readonly aliases: readonly string[];
  readonly invariants: readonly string[];
  readonly updatedAt: string;
}

export type QuestionKind =
  | "single-choice"
  | "multi-choice"
  | "diagram-compare"
  | "tradeoff"
  | "free-text";

export interface QuestionOption {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly diagramId?: string;
  readonly recommended?: boolean;
}

export interface Question {
  readonly id: string;
  readonly phase: PhaseId;
  readonly title: string;
  readonly prompt: string;
  readonly kind: QuestionKind;
  readonly reversalCost: "cheap" | "hard";
  readonly options: readonly QuestionOption[];
  readonly status: "open" | "answered";
  readonly answer?: {
    readonly selectedOptionIds: readonly string[];
    readonly freeText: string;
    readonly answeredAt: string;
  };
  readonly createdAt: string;
}

export interface ScreenRegionMetadata {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly matchedComponents: readonly string[];
  readonly textExcerpt?: string;
}

export interface TextSelectionMetadata {
  readonly quote: string;
  readonly prefix?: string;
  readonly suffix?: string;
  readonly containerComponent?: string;
  readonly heading?: string;
  readonly pageSlug?: string;
}

export interface CommentTarget {
  readonly kind:
    | "page"
    | "section"
    | "diagram"
    | "diagram-node"
    | "diagram-edge"
    | "diagram-region"
    | "decision"
    | "glossary-term"
    | "question"
    | "plan-step"
    | "ui-element"
    | "screen-region"
    | "text-selection";
  readonly id: string;
  readonly label?: string;
  readonly selector?: string;
  readonly region?: ScreenRegionMetadata;
  readonly textSelection?: TextSelectionMetadata;
}

export interface CommentContext {
  readonly phase: PhaseId;
  readonly selfDev: boolean;
  readonly uiFrozen?: boolean;
  readonly urlPath?: string;
  readonly targetExcerpt?: string;
  readonly viewport?: { readonly width: number; readonly height: number };
}

export interface Comment {
  readonly id: string;
  readonly phase: PhaseId;
  readonly target: CommentTarget;
  readonly author: "human" | "agent";
  readonly body: string;
  readonly status: "draft" | "queued" | "sent" | "resolved";
  readonly context?: CommentContext;
  readonly signalId?: string;
  readonly resolutionNote?: string;
  readonly createdAt: string;
  readonly updatedAt?: string;
  readonly resolvedAt?: string;
}

export interface InboxEntry {
  readonly id: string;
  readonly summary: string;
  readonly phase: PhaseId;
  readonly targetId?: string;
  readonly read: boolean;
  readonly createdAt: string;
}

export interface HypothesisMeasure {
  readonly id: string;
  readonly metric: string;
  readonly target: string;
  readonly timeframe: string;
  /** Where the real data lives (e.g., Datadog metric, SQL/CUR table, repo test suite, .atelier JSON). */
  readonly dataSource?: string;
  /** Exact tool, MCP server, query, or CLI command the agent must use to extract the measure. */
  readonly extractionTool?: string;
}

export interface PlanCheck {
  readonly id: string;
  readonly description: string;
  readonly command?: string;
  readonly kind: "invariant" | "fitness-function" | "acceptance" | "property";
}

export type PlanStepStatus = "pending" | "in-progress" | "done" | "blocked";

export interface PlanStep {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status?: PlanStepStatus;
  readonly completedAt?: string;
  readonly note?: string;
}

export interface ExecutablePlan {
  readonly title: string;
  readonly intent: string;
  readonly constraints: readonly string[];
  readonly invariants: readonly string[];
  readonly steps: readonly PlanStep[];
  readonly checks: readonly PlanCheck[];
  readonly measures: readonly HypothesisMeasure[];
  readonly reportInstruction: string;
  readonly updatedAt: string;
}

export interface BuildReport {
  readonly status: "pending" | "passed" | "partial" | "blocked";
  readonly summary: string;
  readonly builtItems: readonly string[];
  readonly checkResults: readonly {
    readonly checkId: string;
    readonly passed: boolean;
    readonly details: string;
  }[];
  readonly blockers: readonly string[];
  readonly deviations: readonly string[];
  readonly remainingWork: readonly string[];
  readonly machineryImprovements: readonly string[];
  readonly updatedAt: string;
}

export function normalizeEnabledPhases(
  phases: readonly PhaseId[],
): readonly PhaseId[] {
  const set = new Set<PhaseId>(phases);
  // Discover and Plan are always available as the minimal progressive baseline.
  set.add("discover");
  set.add("plan");
  return ALL_PHASES.filter((p) => set.has(p));
}
