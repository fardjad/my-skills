---
slug: 05d-adr-002-signal-protocol
type: adr-record
phase: model
status: approved
order: 57
parentSlug: 05d-decisions-and-adrs
title: "ADR-002: Receiver-Agnostic Signal Protocol"
summary: Decouple the web UI from any single agent harness via a 3-state
  single/batch signal queue.
updatedAt: 2026-12-19T20:39:47.927Z
---

Back to [Decisions & ADRs](page:05d-decisions-and-adrs).

## Context

Users switch between coding harnesses (OMP, Claude Code, Claude Desktop, future MCP servers or team backends). Hard-coding an LLM SDK or one harness API into the web app would lock Atelier to a single vendor.

## Options compared

| Option | Upside | Downside | Reversal cost |
| --- | --- | --- | --- |
| Direct LLM / IDE plugin integration | One process | Vendor lock-in, breaks across harnesses | Hard |
| Receiver-agnostic 3-state signal queue (`pending -> acknowledged -> completed`) | Works with CLI today, MCP/service tomorrow; supports live UI waiting state | Needs a running listener process | Hard |

## Decision and consequences

- The web UI emits structured signals with immutable context and renders live Waiting / Agent Working / Agent Finished feedback.
- Listeners claim signals immediately (`acknowledgeSignal`) to prevent duplicate pickup and finish via `atelier ack`.
