---
slug: 05d-adr-004-core-vs-playbook
type: adr-record
phase: model
status: approved
order: 59
parentSlug: 05d-decisions-and-adrs
title: "ADR-004: Core Domain vs. Playbook Boundary (DEC-012)"
summary: Keep src/model/ strictly methodology-agnostic while concrete Playbooks
  and built-in templates live in src/playbooks/.
updatedAt: 2026-12-19T22:47:34.550Z
---

## Context

During v1, the 16 Hyperagentic document templates and `DEFAULT_HYPERAGENTIC_PLAYBOOK` originally lived inside `src/model/templates.ts` and `src/model/playbook.ts`, mixing opinionated methodology data with universal core schemas.

## Decision (DEC-012)

- **`src/model/`** owns only universal entities (`Initiative`, `PageDocument`, `Comment`, `Signal`, `Diagram`, `Decision`, `ExecutablePlan`, `BuildReport`), the deterministic drift engine, Atelier Impact telemetry, and generic `Playbook` / `DocumentTemplate` interfaces and evaluators.
- **`src/playbooks/hyperagentic/`** owns concrete built-in Playbook definitions, `requiredPhases`, `highLeveragePhases`, `templateDependencies`, and all 16 built-in templates.
- Enforced by an automated boundary test in `src/atelier.test.ts` asserting `src/model/` never imports `src/playbooks/`.

## Consequences

- Adding a second built-in Playbook is just adding a sibling folder under `src/playbooks/` with zero edits to `src/model/`.
- `ExecutablePlan` and `BuildReport` remain first-class core types since Atelier is purpose-built for software engineering handoff.
