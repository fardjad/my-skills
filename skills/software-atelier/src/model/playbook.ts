import type { Decision } from "./decisions.ts";
import type { Diagram } from "./diagrams.ts";
import {
  type DocumentTemplate,
  type DocumentType,
  mergeDocumentTemplates,
} from "./templates.ts";
import type {
  BuildReport,
  DiscoverySource,
  ExecutablePlan,
  GlossaryTerm,
  PageDocument,
  PhaseId,
  Question,
} from "./workspace.ts";

export type PhaseCompletionRule =
  | {
      readonly kind: "doc-type-progressed";
      readonly docType: DocumentType;
      readonly minCount: number;
      readonly requireApproved?: boolean;
    }
  | { readonly kind: "has-sources"; readonly minCount: number }
  | { readonly kind: "no-stale-decisions"; readonly minCount: number }
  | { readonly kind: "has-glossary-terms"; readonly minCount: number }
  | { readonly kind: "has-diagrams"; readonly minCount: number }
  | { readonly kind: "has-plan-checks"; readonly minCount: number }
  | { readonly kind: "no-open-questions" }
  | { readonly kind: "report-submitted"; readonly requirePassed?: boolean };

export interface PhaseCompletionCriterion {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly rule: PhaseCompletionRule;
}

export interface EvaluatedCriterion {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly met: boolean;
  readonly detail: string;
}

export interface PhaseCompletionSummary {
  readonly criteria: readonly EvaluatedCriterion[];
  readonly metCount: number;
  readonly totalCount: number;
  readonly percent: number;
}

export interface PhaseFrontPageSpec {
  readonly goal: string;
  readonly instructions: string;
  readonly outcomes: readonly string[];
}

export interface PlaybookPhase {
  readonly id: PhaseId;
  readonly label: string;
  readonly shortLabel: string;
  readonly order: number;
  readonly defaultEnabled: boolean;
  readonly frontPage: PhaseFrontPageSpec;
  readonly completionCriteria: readonly PhaseCompletionCriterion[];
}

export interface PlanCompilerSpec {
  readonly strategy: string;
  readonly outputTemplateId: DocumentType;
  readonly requiredTemplateIds: readonly DocumentType[];
  readonly principles: readonly string[];
}

export interface PlaybookTemplateDependency {
  readonly fromDocType: DocumentType;
  readonly dependsOnDocType: DocumentType;
  readonly reason: string;
}

export interface Playbook {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly version: string;
  /** Phases that remain enabled on every initiative instantiated from this Playbook. */
  readonly requiredPhases?: readonly PhaseId[];
  /** Phases counted as upstream/high-leverage critique in Atelier Impact telemetry. */
  readonly highLeveragePhases?: readonly PhaseId[];
  /** Intra-phase or cross-template dependency edges declared by this Playbook. */
  readonly templateDependencies?: readonly PlaybookTemplateDependency[];
  readonly planCompiler: PlanCompilerSpec;
  readonly phases: readonly PlaybookPhase[];
  readonly templates: readonly DocumentTemplate[];
  readonly source: "builtin" | "custom";
}


export interface PhaseEvaluationContext {
  readonly phase: PhaseId;
  readonly pages: readonly PageDocument[];
  readonly sources: readonly DiscoverySource[];
  readonly decisions: readonly Decision[];
  readonly glossary: readonly GlossaryTerm[];
  readonly diagrams: readonly Diagram[];
  readonly questions: readonly Question[];
  readonly plan: ExecutablePlan | null;
  readonly report: BuildReport | null;
}

export function evaluatePhaseCompletion(
  playbookPhase: PlaybookPhase,
  ctx: PhaseEvaluationContext,
): PhaseCompletionSummary {
  const criteria: EvaluatedCriterion[] = playbookPhase.completionCriteria.map((c) => {
    const r = c.rule;
    switch (r.kind) {
      case "doc-type-progressed": {
        const matching = ctx.pages.filter((p) => p.docType === r.docType);
        const progressed = matching.filter((p) =>
          r.requireApproved
            ? p.status === "approved"
            : p.status !== "seed" && p.status !== "stale",
        );
        const met = progressed.length >= r.minCount;
        return {
          id: c.id,
          label: c.label,
          ...(c.description ? { description: c.description } : {}),
          met,
          detail: `${progressed.length}/${r.minCount} ${r.requireApproved ? "approved" : "progressed"} (${matching.length} total)`,
        };
      }
      case "has-sources": {
        const count = ctx.sources.length;
        return {
          id: c.id,
          label: c.label,
          ...(c.description ? { description: c.description } : {}),
          met: count >= r.minCount,
          detail: `${count}/${r.minCount} sources`,
        };
      }
      case "no-stale-decisions": {
        const total = ctx.decisions.length;
        const stale = ctx.decisions.filter((d) => d.status === "stale").length;
        const met = total >= r.minCount && stale === 0;
        return {
          id: c.id,
          label: c.label,
          ...(c.description ? { description: c.description } : {}),
          met,
          detail:
            total === 0
              ? `0/${r.minCount} decisions`
              : stale > 0
                ? `${total} decisions, ${stale} stale`
                : `${total} decisions, 0 stale`,
        };
      }
      case "has-glossary-terms": {
        const count = ctx.glossary.length;
        return {
          id: c.id,
          label: c.label,
          ...(c.description ? { description: c.description } : {}),
          met: count >= r.minCount,
          detail: `${count}/${r.minCount} terms`,
        };
      }
      case "has-diagrams": {
        const count = ctx.diagrams.filter((d) => d.phase === ctx.phase).length;
        return {
          id: c.id,
          label: c.label,
          ...(c.description ? { description: c.description } : {}),
          met: count >= r.minCount,
          detail: `${count}/${r.minCount} diagrams`,
        };
      }
      case "has-plan-checks": {
        const count = ctx.plan?.checks.length ?? 0;
        return {
          id: c.id,
          label: c.label,
          ...(c.description ? { description: c.description } : {}),
          met: count >= r.minCount,
          detail: `${count}/${r.minCount} checks`,
        };
      }
      case "no-open-questions": {
        const phaseQs = ctx.questions.filter((q) => q.phase === ctx.phase);
        const open = phaseQs.filter((q) => q.status === "open").length;
        return {
          id: c.id,
          label: c.label,
          ...(c.description ? { description: c.description } : {}),
          met: open === 0,
          detail:
            phaseQs.length === 0
              ? "0 open"
              : `${open} open / ${phaseQs.length} total`,
        };
      }
      case "report-submitted": {
        const met = Boolean(
          ctx.report && (!r.requirePassed || ctx.report.status === "passed"),
        );
        return {
          id: c.id,
          label: c.label,
          ...(c.description ? { description: c.description } : {}),
          met,
          detail: ctx.report ? `status: ${ctx.report.status}` : "not submitted",
        };
      }
    }
  });

  const metCount = criteria.filter((c) => c.met).length;
  const totalCount = criteria.length;
  const percent = totalCount === 0 ? 100 : Math.round((metCount / totalCount) * 100);
  return { criteria, metCount, totalCount, percent };
}

export function mergePlaybooks(
  builtinPlaybooks: readonly Playbook[],
  customPlaybooks: readonly Playbook[],
  customTemplates: readonly DocumentTemplate[],
): readonly Playbook[] {
  const byId = new Map<string, Playbook>();
  for (const bp of builtinPlaybooks) {
    byId.set(bp.id, {
      ...bp,
      templates: mergeDocumentTemplates(bp.templates, customTemplates),
    });
  }
  for (const custom of customPlaybooks) {
    byId.set(custom.id, {
      ...custom,
      templates: mergeDocumentTemplates(custom.templates, customTemplates),
      source: "custom",
    });
  }
  return Array.from(byId.values());
}

export function resolvePlaybook(
  playbookId: string | undefined,
  playbooks: readonly Playbook[],
  fallback?: Playbook,
): Playbook {
  const resolved =
    playbooks.find((p) => p.id === playbookId) ?? playbooks[0] ?? fallback;
  if (!resolved) {
    throw new Error(`No playbooks registered (requested "${playbookId ?? "default"}")`);
  }
  return resolved;
}
