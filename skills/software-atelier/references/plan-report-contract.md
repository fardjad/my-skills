# Executable Plan & Build Report Contract

## Executable Plan (`atelier save-plan` / `atelier get-plan`)

Frame plans around **intent, domain invariants, explicit constraints, and deterministic verification checks** ("constraints before instructions"):

- `title` & `intent`: What problem is being solved and why.
- `constraints`: Explicit boundaries and non-goals.
- `invariants`: Domain rules that must always hold.
- `steps`: High-level implementation slices (not line-by-line micromanagement).
- `checks`: Deterministic commands (`invariant`, `fitness-function`, `acceptance`, `property`).
- `measures`: Quantifiable hypothesis measures (`metric`, `target`, `timeframe`) carried from Discovery.
- `reportInstruction`: Mandatory instruction for the implementing agent to run all checks and submit a build report via `atelier submit-report`.

## Build Report (`atelier submit-report`)

Submitted only after verification checks run:
- `status`: `passed` | `partial` | `blocked`
- `summary`, `builtItems`, `checkResults`, `blockers`, `deviations`, `remainingWork`, `machineryImprovements`.
