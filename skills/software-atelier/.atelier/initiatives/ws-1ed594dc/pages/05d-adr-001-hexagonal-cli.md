---
slug: 05d-adr-001-hexagonal-cli
type: adr-record
phase: model
status: approved
order: 56
parentSlug: 05d-decisions-and-adrs
title: "ADR-001: Hexagonal & CLI-Only Boundary"
summary: Enforce inward-only hexagonal layers and require agents to interact
  strictly via atelier CLI subcommands.
updatedAt: 2026-12-19T20:39:47.873Z
---

Back to [Decisions & ADRs](page:05d-decisions-and-adrs).

## Context

Atelier starts with local filesystem storage under `.atelier/`, but needs a clean path to SQLite, Postgres, or a shared team database later without rewriting domain logic or retraining agents.

## Options compared

| Option | Upside | Downside | Reversal cost |
| --- | --- | --- | --- |
| Agents edit `.atelier/` files directly | Zero CLI maintenance | Locks every agent prompt to filesystem layout; breaks DB swap | Hard |
| Hexagonal ports + CLI-only agent boundary | Persistence and receivers stay swappable; invariants run on every write | Requires thin CLI subcommands for every mutation | Hard |

## Decision and consequences

- Agents read and write workspace state only through `atelier` CLI subcommands backed by `AtelierService` and `WorkspaceRepository`.
- Repo-native import-boundary tests in `src/atelier.test.ts` enforce `infrastructure -> application -> model`.
