---
slug: 07b-hypothesis-dashboard
type: hypothesis-dashboard
phase: report
status: approved
order: 75
title: Hypothesis Dashboard & Data Sources
summary: Dedicated initiative hypothesis dashboard specifying exact data sources
  and agent extraction tools for each measure.
updatedAt: 2026-12-19T22:47:34.973Z
---

## Data Sources & Agent Extraction Plan

Every hypothesis measure for this initiative declares where its real evidence lives and the exact tool the agent must run to extract it. Click **Extract & Verify with Agent** above to re-run extraction and update the scorecard.

| Measure | Data Source | Extraction Tool / Command | Target |
| --- | --- | --- | --- |
| Hidden-assumption rework | `.atelier/initiatives/<id>/decisions.json` | `bun run src/cli.ts snapshot` | **0** stale or proposed hard decisions |
| Human review leverage | `.atelier/initiatives/<id>/comments.json` | `bun run src/cli.ts impact-report` | **>= 70%** of human comments in Discuss/Model/Plan |
| Feedback loop pickup latency | `.atelier/signals.json` | `bun run src/cli.ts impact-report` | **Median < 5.0 s** |
| Architectural boundary drift | `src/model/**` & `src/application/**` | `bun test` (hexagonal fitness suite) | **0** forbidden imports |

## Latest Verified Findings

- **Settled one-way doors (Met)**: 6/6 hard decisions accepted with 0 stale dependencies.
- **Feedback pickup speed (Met)**: 171 ms median pickup (p90 466 ms) across 11 workspace signals — well under the 5 s target.
- **Architectural boundaries (Met)**: `bun test` confirmed 0 forbidden imports across `src/model/` and `src/application/` (17/17 tests, 112 assertions, including DEC-012 src/model/ -> src/playbooks/ boundary check).
- **Upstream review leverage (Missed — 15%)**: 11 of 13 workspace comments landed in Discover during problem/solution tightening rather than Discuss/Model/Plan. Useful signal to engage earlier in Model/Discuss on the next initiative.
