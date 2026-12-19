---
slug: 05d-decisions-and-adrs
type: adr-index
phase: model
status: approved
order: 55
title: Decisions & ADRs
summary: Architectural Decision Records (ADRs) for hard-to-reverse design
  choices in Model & Design.
updatedAt: 2026-12-19T22:47:34.623Z
---

## Architecture decision records

Only hard-to-reverse choices with real tradeoffs get a dedicated ADR page here. All verdicts also stay live in the Living Decisions ledger under Discuss & Decide.

| ADR | Linked Decision | Summary | Reversal cost | Page |
| --- | --- | --- | --- | --- |
| ADR-001 | `DEC-002` | Hexagonal Ports & Adapters with CLI-only agent boundary | Hard | [ADR-001: Hexagonal & CLI-Only Boundary](page:05d-adr-001-hexagonal-cli) |
| ADR-002 | `DEC-003` | Receiver-agnostic 3-state signal protocol | Hard | [ADR-002: Receiver-Agnostic Signal Protocol](page:05d-adr-002-signal-protocol) |
| ADR-003 | `DEC-004`, `DEC-008` | Hybrid Markdown + JSON storage with git/runtime split | Hard | [ADR-003: Hybrid Storage & Runtime Split](page:05d-adr-003-storage-layout) |
- [ADR-004: Core Domain vs. Playbook Boundary (DEC-012)](page:05d-adr-004-core-vs-playbook) — separates pure `src/model/` schemas from concrete `src/playbooks/hyperagentic/` data.
