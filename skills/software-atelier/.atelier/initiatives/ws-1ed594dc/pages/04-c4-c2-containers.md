---
slug: 04-c4-c2-containers
type: c4-view
phase: model
status: approved
order: 37
parentSlug: 04-c4-architecture
title: "C2: Containers"
summary: "Runtime containers: React web client, Hono HTTP/SSE server, CLI
  receiver, and .atelier/ storage."
updatedAt: 2026-12-19T22:47:33.974Z
---

Back to [C4 Architecture](page:04-c4-architecture).

## Container diagram

```mermaid
flowchart TB
  UI[Web UI: React + Tailwind v4] -->|REST JSON + SSE| SRV[HTTP/SSE Server: Bun + Hono]
  SRV -->|WorkspaceRepository port| FS[Filesystem Store: .atelier/]
  CLI[CLI Listener & Commands: src/cli.ts] -->|WorkspaceRepository port| FS
  AG[Agent Harness] -->|stdout JSON / CLI calls| CLI
  SRV -.->|fs.watch live reload| FS
```

## Container responsibilities

| Container | Technology | Responsibility |
| --- | --- | --- |
| Web UI | React, TypeScript, Tailwind v4, Mermaid | Interactive docbook, inline comments, area capture, diagram canvas, live status bar |
| HTTP/SSE Server | Bun, Hono, Zod | Serves bundled client, validates API mutations, broadcasts SSE workspace and HMR events |
| CLI | Bun (`src/cli.ts`) | Blocks for signals (`listen`), claims and acknowledges signals (`ack`), mutates workspace artifacts |
| Filesystem Store | Markdown + YAML frontmatter + JSON | Persists shareable initiative docs in `.atelier/initiatives/` and runtime queues in `.atelier/` |

## Post-v1 Container Additions (DEC-008 & DEC-012)

| Container / Module | Path | Responsibility |
| --- | --- | --- |
| Built-in Playbooks | `src/playbooks/hyperagentic/` | Concrete Hyperagentic Playbook, phase metadata (`requiredPhases`, `highLeveragePhases`, `templateDependencies`), and 16 document templates |
| Drift & Impact Engines | `src/model/dependencies.ts`, `src/model/impact-report.ts` | Deterministic cross-phase content-hash drift DAG and per-initiative Atelier Impact telemetry |
| Ephemeral Runtime Queues | `.atelier/.local/` | Gitignored `signals.json` and per-initiative `inbox.json` separated from shareable planning docs |
