---
slug: 04a-model-playbook
type: domain-entity
phase: model
status: approved
order: 41
parentSlug: 04-domain-model-and-invariants
title: "Model: Playbook"
summary: Reusable container of phases, completion criteria, document templates,
  and plan compiler rules.
updatedAt: 2026-12-19T21:39:04.554Z
---

Back to [Domain Model index](page:04-domain-model-and-invariants).

## Purpose

A Playbook defines how an Initiative runs from discovery through post-build reporting. Starting an Initiative clones a Playbook's phase structure, document templates, and plan compilation rules so teams do not reinvent process from scratch.

## Schema

```ts
export interface Playbook {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly phases: readonly PlaybookPhase[];
  readonly compiler: PlanCompilerSpec;
  readonly source: "builtin" | "custom";
}

export interface PlaybookPhase {
  readonly id: PhaseId;
  readonly label: string;
  readonly goal: string;
  readonly outcomes: readonly string[];
  readonly completionCriteria: readonly PhaseCompletionCriterion[];
}

export interface PhaseCompletionCriterion {
  readonly id: string;
  readonly label: string;
  readonly rule:
    | { readonly kind: "doc-type-progressed"; readonly docType: DocumentType; readonly minCount: number }
    | { readonly kind: "sources-count"; readonly minCount: number }
    | { readonly kind: "decisions-all-resolved" }
    | { readonly kind: "diagrams-count"; readonly minCount: number }
    | { readonly kind: "glossary-count"; readonly minCount: number }
    | { readonly kind: "plan-saved" }
    | { readonly kind: "report-submitted" };
}
```

## Invariants

1. Every Playbook includes at least `discover` and `plan` phases.
2. Completion criteria are evaluated deterministically from workspace state (never manual checkboxes that drift out of sync).
3. Custom playbooks with the same `id` override built-in playbooks cleanly without mutating defaults.

## Snippet

```ts
// Evaluate live phase completion from workspace snapshot
const progress = evaluatePhaseCompletion(playbookPhase, {
  pages,
  sources,
  decisions,
  glossary,
  diagrams,
  questions,
  plan,
  report,
});
// -> { met: 4, total: 4, percent: 100, results: [...] }
```

## Core vs. Playbook Ownership (DEC-012)

- **Core (`src/model/`)** defines only the generic TypeScript interfaces and evaluators (`Playbook`, `PlaybookPhase`, `DocumentTemplate`, `mergePlaybooks()`, `evaluatePhaseCompletion()`).
- **Playbook (`src/playbooks/hyperagentic/`)** owns:
  - Concrete phase definitions (`PhaseId = string`, `requiredPhases`, phase order, and high-leverage phase tags for Atelier Impact).
  - Phase-flow dependency rules (`problem-brief -> hypotheses-measures`, cross-phase flow edges) consumed by the core drift engine.
  - Concrete built-in `DocumentTemplate` definitions (the 16 Hyperagentic templates) and `DEFAULT_HYPERAGENTIC_PLAYBOOK`.
