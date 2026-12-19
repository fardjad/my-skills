---
slug: 05-use-cases-and-boundaries
type: architecture-boundaries
phase: model
status: approved
order: 50
title: Code Layout & Architecture
summary: Hexagonal folder hierarchy, module responsibilities, models/ports
  owned, and boundary rules (no implementation code).
guidance: Focus on application use cases, ports, and boundaries. Enforce
  infrastructure rules via executable architectural fitness functions instead of
  manual diff inspection.
updatedAt: 2026-12-19T22:47:34.333Z
---

## Hexagonal layer hierarchy

```mermaid
flowchart LR
  INFRA[src/infrastructure/] -->|implements ports & invokes use cases| APP[src/application/]
  APP -->|orchestrates pure entities & rules| MODEL[src/model/]
```

Dependencies point strictly inward. Nothing in `model/` knows about persistence, HTTP, or React; nothing in `application/` imports a concrete adapter.

## Responsibility map

| Layer | Folder | Responsibility | Key models / ports | Detail page |
| --- | --- | --- | --- | --- |
| Domain | `src/model/` | Pure entities, value objects, invariants, playbooks, templates | `Playbook`, `Initiative`, `PageDocument`, `Decision`, `Comment`, `Signal` | [Layer: Domain Model](page:05a-layer-model) |
| Application | `src/application/` | Use-case orchestration and outbound port contracts | `AtelierService`, `WorkspaceRepository`, `EventBus` | [Layer: Application & Ports](page:05b-layer-application) |
| Infrastructure | `src/infrastructure/` | Concrete filesystem adapter, Hono HTTP/SSE server, React UI, CLI | `FilesystemWorkspaceRepository`, `InMemoryEventBus`, Web UI | [Layer: Infrastructure Adapters](page:05c-layer-infrastructure) |

## Repo-native boundary checks

- `src/model/` never imports `src/application/` or `src/infrastructure/`.
- `src/application/` never imports `src/infrastructure/`.
- Both rules run as deterministic assertions inside `src/atelier.test.ts` on every `bun test`.

## Final v1 Top-Level Source Layout (4 Modules — DEC-012)

```text
src/
├── model/          # Pure entities, invariants, drift engine, Atelier Impact, Playbook/Template schemas (0 external deps)
├── playbooks/      # Concrete built-in Playbooks (hyperagentic/playbook.ts + 16 templates.ts)
├── application/    # AtelierService use cases + outbound ports (WorkspaceRepository, EventBus)
└── infrastructure/ # FilesystemWorkspaceRepository (.atelier/.local/ split), Hono HTTP+SSE, React client, CLI
```

Enforced by `src/atelier.test.ts`: `src/model/` never imports `application/`, `infrastructure/`, or `playbooks/`.
