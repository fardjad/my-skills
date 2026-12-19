---
slug: 04-c4-c1-context
type: c4-view
phase: model
status: approved
order: 36
parentSlug: 04-c4-architecture
title: "C1: System Context"
summary: Human reviewer, coding agent harness, target repository, and Software
  Atelier boundary.
updatedAt: 2026-12-19T20:39:46.898Z
---

Back to [C4 Architecture](page:04-c4-architecture).

## System context diagram

```mermaid
flowchart LR
  H[Human Reviewer] -->|reads, comments, triggers actions| AT[Software Atelier]
  AT -->|emits JSON signals| AG[Agent Harness: OMP / Claude Code / MCP]
  AG -->|reads code & runs tests| REPO[Target Repository]
  AG -->|updates workspace via atelier CLI| AT
```

## Boundaries and responsibilities

| Actor / system | Responsibility | Boundary |
| --- | --- | --- |
| Human Reviewer | Reviews domain models, tradeoffs, plans; emits anchored feedback | Local browser over HTTP/SSE |
| Software Atelier | Renders documents and diagrams, tracks decisions/comments, manages signal queue | Local process bound to `.atelier/` |
| Agent Harness | Claims signals, inspects target repo, writes structured updates, acknowledges signals | Strictly `atelier` CLI subcommands |
| Target Repository | Source of truth for code, tests, and fitness checks | Direct repo filesystem / git |
