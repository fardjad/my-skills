# Optional Ports & Adapters (Hexagonal) Architecture Template

Opt-in architecture style (never part of Atelier's core domain or forced on repos using another style). Add the **`ports-and-adapters`** document template under **Model & Design** when an initiative chooses hexagonal layering:

## Layering & Inward Dependency Direction

`infrastructure → application → model` (with `config` isolated at the edge):

1. **`model/`**: Pure entities, aggregates, value objects, domain invariants. Zero framework, HTTP, DB, or CLI imports.
2. **`application/`**: Use cases, orchestration, and `ports/` contracts. Imports only `model/` and its own `ports/`.
3. **`infrastructure/`**: Concrete adapters implementing `ports/` (persistence, web, CLI, external clients).

## Executable Fitness Functions

Include deterministic boundary checks in the executable plan (`kind: "fitness-function"`):
- `model/` never imports `application/` or `infrastructure/`.
- `application/` never imports `infrastructure/`.
- Critical domain invariants live in one canonical place in `model/`.
