---
slug: 05c-layer-infrastructure
type: layer-responsibility
phase: model
status: approved
order: 53
parentSlug: 05-use-cases-and-boundaries
title: "Layer: Infrastructure Adapters (src/infrastructure/)"
summary: Concrete adapters for filesystem persistence, HTTP/SSE transport, React
  UI, and CLI signaling.
updatedAt: 2026-12-19T22:47:34.477Z
---

Back to [Code Layout & Architecture](page:05-use-cases-and-boundaries).

## Folder hierarchy

```text
src/infrastructure/
  persistence/
    filesystem-workspace-repository.ts  — Hybrid Markdown + YAML frontmatter and JSON storage under .atelier/
  events/
    in-memory-event-bus.ts              — In-process pub/sub bridging service mutations to SSE clients
  web/
    server.ts                           — Hono HTTP/SSE server, Zod request validation, file watcher, self-dev rebuilds
    client/
      App.tsx                           — Three-pane shell, comment composer/queue, search/filters, modals
      components/
        PhaseOutline.tsx                — Initiative -> Phase -> Document/Child navigation tree
        DocumentCard.tsx                — Document header, status, quick actions, in-page TOC
        MarkdownViewer.tsx              — Markdown, syntax highlighting, inline Mermaid, diagram embeds, page links
        DiagramCanvas.tsx               — Declarative JSON-to-SVG canvas with zoom/pan and element comment pins
        AgentActivityBar.tsx            — Live waiting/working/finished signal status banner
        SelfDevInspector.tsx            — Interactive DOM picker and tree explorer (--self-dev)
        RegionCommentOverlay.tsx        — Frozen-UI rectangle capture (⌘⇧A)
src/cli.ts                              — Driving adapter: serve, listen, ack, snapshot, upsert-* subcommands
```

## Responsibilities

- Translates external inputs (HTTP requests, browser interactions, CLI flags, filesystem events) into `AtelierService` calls.
- Owns all visual chrome, bundling, SSE streaming, and file serialization so the domain and application layers stay pure.

## Final Storage & Adapter Details (DEC-008 & UI Polish)

- **Runtime Queue Isolation (`.atelier/.local/`)**: `FilesystemWorkspaceRepository` stores `signals.json` at `.atelier/.local/signals.json` and per-initiative `inbox.json` at `.atelier/.local/initiatives/<id>/inbox.json`, auto-generates `.atelier/.local/.gitignore` (`*`), and transparently migrates legacy files on first read.
- **Additional HTTP & CLI Surface**: `GET /api/drift`, `POST /api/drift/reconcile`, `GET/PUT /api/impact-report`, `PATCH /api/plan/steps/:id`, `POST /api/plan/execute`; CLI `drift`, `reconcile`, `impact-report`, `save-impact-report`, `complete-step`.
- **UI Safety & Focus**: Removed the complex custom-template editor modal (`TemplateManager`; custom templates stay YAML-only under `.atelier/templates/*.yaml`), added `ConfirmDialog` on all deletions, added sidebar multi-select batch deletion respecting `playbook.requiredPhases`, and added read-only cover-page notices.
