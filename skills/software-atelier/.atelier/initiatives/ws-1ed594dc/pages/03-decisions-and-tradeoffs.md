---
slug: 03-decisions-and-tradeoffs
type: decision-log
phase: discuss
status: approved
order: 30
title: Tradeoffs & Living Verdicts
summary: Settled one-way doors and cheap defaults from DESIGN.md and our
  iterative design sessions.
guidance: "Triage by reversal cost (hyperagentic): move fast on cheap-to-reverse
  choices; surface hard-to-reverse one-way doors (schemas, external contracts,
  auth, core invariants) for deliberate human verdict."
updatedAt: 2026-12-19T20:27:22.378Z
---

## Hard-to-Reverse Decisions (One-Way Doors)

- **DEC-001 (Hexagonal Ports & Adapters)**: All persistence and event transport live behind `src/application/ports/`. Domain logic in `src/model/` stays pure and enforced by executable fitness tests.
- **DEC-002 (CLI-First Receiver Boundary)**: Agents read/write workspace state strictly via `atelier` CLI subcommands and listen on `atelier listen`, keeping the signal contract identical when an MCP server adapter is added in v2.
- **DEC-003 (Playbook → Initiative → Phase → Document Hierarchy)**: Playbooks own phase structure, completion criteria, templates, and plan compilation rules. Workspaces host multiple isolated Initiatives under `.atelier/initiatives/<id>/`.
- **DEC-004 (Hybrid Markdown + JSON Persistence)**: Human-readable Markdown with YAML frontmatter for documents (`pages/*.md`), YAML for custom Playbooks/Templates, and JSON for structured ledgers (decisions, glossary, diagrams, comments, signals, plan, report).

## Cheap-to-Reverse Defaults

- **DEC-005 (React + Declarative JSON-to-SVG + Mermaid)**: Declarative JSON-to-SVG gives stable `data-id` selection for regions, nodes, and edges with zoom/pan and comment pins; Mermaid serves as fallback.
- **DEC-006 (Flat Sharp-Corner Design System)**: Zero border-radius, no shadows, `light-dark()` semantic CSS tokens, with System / Light / Dark switching.
- **DEC-007 (Dedicated `--self-dev` Mode)**: Self-Dev inspector, DOM tree picker, UI freeze (`⌘⇧F`), and hot reload activate only under `--self-dev` so normal workspace sessions stay uncluttered.

## Grilling Notes

- Resolved: How should comments carry context so agents never get confused? -> Snapshot `CommentContext` at capture time, link `signalId` on flush, and auto-resolve with `resolutionNote` on `atelier ack`.
- Resolved: How should users annotate menus/popovers or arbitrary UI regions? -> Universal `⌘⇧A` frozen-UI rectangle selector detects intersected components and text excerpts in both normal and Self-Dev modes.
