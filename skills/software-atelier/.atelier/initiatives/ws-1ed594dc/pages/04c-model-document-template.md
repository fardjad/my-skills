---
slug: 04c-model-document-template
type: domain-entity
phase: model
status: approved
order: 43
parentSlug: 04-domain-model-and-invariants
title: "Model: DocumentTemplate & PageDocument"
summary: Declarative document blueprint (blocks, guidance, actions) and its
  persisted Markdown instance.
updatedAt: 2026-12-19T20:39:47.373Z
---

Back to [Domain Model index](page:04-domain-model-and-invariants).

## Purpose

`DocumentTemplate` defines what a document is for, what interactive blocks appear alongside it, and which quick-actions emit signals to the agent. `PageDocument` is the live Markdown + YAML frontmatter instance stored under `.atelier/initiatives/<id>/pages/`.

## Schema

```ts
export type DocumentStatus = "seed" | "draft" | "review" | "approved" | "stale";

export interface DocumentTemplate {
  readonly id: DocumentType;
  readonly label: string;
  readonly defaultPhase: PhaseId;
  readonly defaultSlug: string;
  readonly guidance: string;
  readonly initialBody: string;
  readonly autoScaffold: boolean;
  readonly blocks: readonly TemplateBlockKind[];
  readonly actions: readonly TemplateActionSpec[];
  readonly capabilities: {
    readonly editableMarkdown: boolean;
    readonly sectionComments: boolean;
    readonly statusTransitions: readonly DocumentStatus[];
  };
  readonly source: "builtin" | "custom";
}

export interface PageDocument {
  readonly slug: string;
  readonly phase: PhaseId;
  readonly docType: DocumentType;
  readonly status: DocumentStatus;
  readonly order: number;
  readonly title: string;
  readonly summary: string;
  readonly body: string;
  readonly updatedAt: string;
}
```

## Invariants

1. Status lifecycle: `seed -> draft -> review -> approved` (or `stale` when upstream changes). First manual or agent edit of a `seed` document automatically promotes it to `draft`.
2. Custom templates override built-ins by matching `id`, and unknown `docType` values fall back safely to the `note` template.

## Snippet

```ts
// Upsert a page through the CLI boundary
// bun run src/cli.ts upsert-page --slug 04a-model-playbook --phase model --type domain-entity --title "Model: Playbook" --body "..."
```
