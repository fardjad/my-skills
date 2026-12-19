---
slug: 05d-adr-003-storage-layout
type: adr-record
phase: model
status: approved
order: 58
parentSlug: 05d-decisions-and-adrs
title: "ADR-003: Hybrid Storage & Runtime Split"
summary: Store prose as Markdown + YAML frontmatter and structured entities as
  JSON, separating committable docs from ephemeral runtime queues.
updatedAt: 2026-12-19T20:39:47.998Z
---

Back to [Decisions & ADRs](page:05d-decisions-and-adrs).

## Context

Teams want human-readable diffs if they opt in to committing planning artifacts, without noisy git churn from transient signals and inbox notifications.

## Options compared

| Option | Upside | Downside | Reversal cost |
| --- | --- | --- | --- |
| Single monolithic JSON file | Trivial serializer | Unreadable Markdown diffs, merge conflicts | Hard |
| Hybrid Markdown + JSON with committable vs. runtime split | Clean prose diffs, typed structured data, zero queue churn | Multiple files per initiative | Hard |

## Decision and consequences

- Pages persist as Markdown with YAML frontmatter (including `parentSlug` for nested trees).
- Decisions, glossary terms, diagrams, questions, comments, playbooks, and templates persist as clean structured files; runtime queues stay ephemeral.
