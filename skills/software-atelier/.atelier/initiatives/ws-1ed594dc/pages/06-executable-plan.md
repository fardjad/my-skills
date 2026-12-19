---
slug: 06-executable-plan
type: executable-plan
phase: plan
status: approved
order: 60
title: Executable Plan (Constraints & Checks)
summary: Self-contained Executable Plan compiled from all settled Discover,
  Discuss, and Model artifacts, Living Decisions, Glossary, and Diagrams.
guidance: Constraints before instructions; checks before inspection. Give the
  implementing agent exact invariants, boundaries, hypothesis measures, and
  non-vacuous verification commands.
updatedAt: 2026-12-19T22:47:34.694Z
---

## Intent & Scope

Ship **Software Atelier v1** inside `skills/software-atelier/` as a self-contained Bun/TypeScript Agent Skill. The skill combines a Playbook-driven multi-initiative workspace, hierarchical document templates (C4, DDD, Code Layout, ADRs, opt-in Ports & Adapters), deterministic cross-phase dependency & drift tracking, interactive diagrams, context-rich comment queues, and a receiver-agnostic signal loop with `--self-dev` live reload.

Compiled from: [Problem Brief](page:01-problem-brief) · [Chosen Solution & Measures](page:02-hypotheses-and-measures) · [Tradeoffs & Living Verdicts](page:03-decisions-and-tradeoffs) · [C4 Architecture](page:04-c4-architecture) · [DDD Domain Model](page:04-domain-model-and-invariants) · [Code Layout](page:05-use-cases-and-boundaries) · [Decisions & ADRs](page:05d-decisions-and-adrs).

## Settled Decisions Carried Forward

| Decision | Reversal Cost | Enforced Contract |
| --- | --- | --- |
| DEC-001 | Hard | Inward-only hexagonal imports: `infrastructure -> application -> model`; `model/` stays pure |
| DEC-002 | Hard | Agents interact strictly via `atelier` CLI subcommands and `atelier listen` |
| DEC-003 | Hard | Playbook -> Initiative -> Phase -> hierarchical Document model with live completion criteria |
| DEC-004 & DEC-008 | Hard | Shareable Markdown/YAML/JSON under `.atelier/initiatives/<id>/`; ephemeral queues under `.atelier/.local/` |
| DEC-010 | Hard | Repo grounding attaches verified `path:line` baseline facts without sneaking in solution choices |
| DEC-012 | Hard | Core (`src/model/`) owns universal entities + generic Playbook/Template interfaces; Playbooks (`src/playbooks/hyperagentic/`) own phase definitions, phase-flow dependency rules, and concrete templates |
| DEC-005, 006, 007, 009, 011 | Cheap | Theme-aware JSON-to-SVG + Mermaid diagrams; flat sharp-corner UI; `--self-dev` + `⌘⇧A` freeze; local JSON measures; resilient text-selection anchoring |

## Domain Invariants & Hard Constraints

- **Layer boundaries**: `src/model/` never imports `application/` or `infrastructure/`; `src/application/` never imports `infrastructure/`.
- **Architecture-agnostic core**: Optional architectural styles (such as Ports & Adapters) live as opt-in `DocumentTemplate` entries, never hardcoded on `WorkspaceConfig` or `CommentContext`.
- **Phase & decision integrity**: `discover` and `plan` are always enabled; changing a Decision verdict transitively marks downstream `dependsOn` decisions `stale`.
- **Deterministic cross-phase drift**: `buildArtifactDependencyGraph` + 64-bit content hashing detect upstream-to-downstream drift across phases without cycles; agents check `atelier drift` and reconcile downstream artifacts before `atelier ack`.
- **Queue & comment atomicity**: `workspace` and `self-dev` comment queues never cross-contaminate; `atelier ack` atomically resolves all linked comments with `resolutionNote`.
- **Text-selection resilience**: Anchor open comments by exact quote first, prefix/suffix fallback second, and retain an explicit `Unanchored` badge + original excerpt if the text changed.
- **Scope guardrails**: Bun all the way, flat sharp-corner UI (`border-radius: 0`, no shadows), MIT attribution in `THIRD_PARTY_LICENSES.md`; no cloud backend, multi-user auth, or CI/CD orchestration in v1.

## Implementation Slices

```mermaid
flowchart LR
  S1[1. Domain Model & Drift Graph] --> S2[2. AtelierService & Ports]
  S2 --> S3[3. FS Adapter & CLI]
  S2 --> S4[4. Hono SSE & React UI]
  S3 --> S5[5. Skill Packaging & Fitness Tests]
  S4 --> S5
```

1. **Pure Domain Model & Drift Engine (`src/model/`)**: `workspace.ts`, `decisions.ts`, `diagrams.ts`, `signals.ts`, `templates.ts` (hierarchical C4/DDD/Code Layout/ADR + opt-in `ports-and-adapters`), `playbook.ts`, and `dependencies.ts`.
2. **Application Service & Ports (`src/application/`)**: `WorkspaceRepository`, `EventBus`, and `AtelierService` with isolated signal queues, automatic dependency baseline recording on every mutation, and phase-ordered reconciliation.
3. **Filesystem Persistence & CLI (`src/infrastructure/persistence/`, `src/cli.ts`)**: Multi-initiative storage with YAML frontmatter (`parentSlug`, `dependsOn`), `dependencies.json`, legacy migration, and full CLI subcommands including `drift` and `reconcile`.
4. **Web Server & Interactive Client (`src/infrastructure/web/`)**: Hono HTTP+SSE server, `--self-dev` HMR, hierarchical sidebar with `stale` drift badges, Initiative/Phase Front Pages with Drift Panel, `DocumentCard` with `Upstream changed` banner, theme-aware `DiagramCanvas`, `TextSelectionCommenter`, frozen-UI `RegionCommentOverlay` (`⌘⇧A`), and `SelfDevInspector`.
5. **DEC-012 Core vs. Playbook Split**: Generalize `PhaseId = string` in core, move `requiredPhases`/phase-flow rules onto `Playbook`, and extract the 16 built-in Hyperagentic templates + `DEFAULT_HYPERAGENTIC_PLAYBOOK` into `src/playbooks/hyperagentic/`.
6. **Skill Packaging & Fitness Tests**: `SKILL.md`, `THIRD_PARTY_LICENSES.md`, `references/` (including `unslop.md`), and `src/atelier.test.ts`.

## Quantifiable Hypothesis Measures (Carried from Discover)

| Measure | Verification Source | Target |
| --- | --- | --- |
| Hidden-assumption rework | `.atelier/initiatives/<id>/decisions.json` | **0** stale or unapproved hard decisions at Plan handoff |
| Human review leverage | `.atelier/initiatives/<id>/comments.json` | **>= 70%** of human comments in Discuss, Model, and Plan |
| Feedback loop pickup latency | Signal `createdAt -> acknowledgedAt` timestamps | **Median < 5s** on completed workspace signals |
| Architectural boundary drift | `bun test` hexagonal fitness assertions | **0** forbidden imports on every run |

## Deterministic Verification Checks

| Check | Kind | Command | Pass Condition |
| --- | --- | --- | --- |
| Strict typecheck | Invariant | `bun run typecheck` | Exit 0 (`strict` + `exactOptionalPropertyTypes`) |
| Client & CSS build | Acceptance | `bun run build:client` | Rebuilds `.tmp/client.js` and `.tmp/styles.css` cleanly |
| Domain, API, drift & boundary suite | Fitness Function | `bun test` | All unit, API, drift, and hexagonal boundary tests pass |
| Cross-phase drift check | Invariant | `bun run src/cli.ts drift` | `driftedCount === 0` |

## Mandatory Post-Build Report Contract

After every verification check passes, submit a build report via:

```bash
bun run src/cli.ts submit-report --json <report.json>
```

Include exact check results, any deviations or blockers, and durable **machinery improvements** (new tests, invariants, template upgrades, or glossary rules) so recurring failures cannot repeat.

## Final v1 CLI, API & UI Guardrails Delivered

- **CLI & API**: `atelier drift`, `atelier reconcile [--id]`, `atelier impact-report`, `atelier save-impact-report`, `atelier complete-step <step-id>`, plus `GET /api/drift`, `POST /api/drift/reconcile`, `GET/PUT /api/impact-report`, `PATCH /api/plan/steps/:id`, and `POST /api/plan/execute`.
- **UI Safety & Ergonomics**: `ConfirmDialog` on every delete/remove action, left-sidebar multi-select batch deletion respecting `playbook.requiredPhases`, read-only cover-page notices, global top-bar `N Stale · Sync with Agent` button, aligned right-sidebar tabs, and removal of the complex `TemplateManager` UI modal (custom templates remain YAML-driven).
