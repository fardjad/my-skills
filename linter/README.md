# skill-linter

Quality linter and 3-stage context-budget analyzer for Agent Skills.

## Prerequisites

- [uv](https://docs.astral.sh/uv/) and Python 3.11+
- `~/.local/bin` on your `PATH` (default `uv tool` executable directory)

## Global installation

Install `skill-linter` globally in editable mode with `uv`:

```sh
# From this directory (linter/)
uv tool install --editable .

# Or from the repository root
just install
# / uv tool install --editable ./linter
```

Editable mode keeps the global `skill-linter` command linked to this checkout so local updates apply immediately and the repository's `.env` file can be found as a fallback.

Verify the installation:

```sh
which skill-linter
skill-linter rules
```

## Configuration and `.env` precedence

To enable LLM semantic rules, copy `../.env.example` to `../.env` at the repository root and set `LLM_API_KEY` (and optionally `LLM_BASE_URL`, `LLM_MODEL`, `LLM_EMBEDDING_MODEL`, `LLM_REASONING_EFFORT`, or `SKILL_LINTER_DISABLE_LLM`).

When `skill-linter check` runs from any directory, it loads the first `.env` file found in this order:

1. Nearest `.env` walking up from the target path (stopping at `.git`).
2. Nearest `.env` walking up from the current working directory (stopping at `.git`).
3. The repository's root `.env` (`../.env`, fallback).

Only the first matching `.env` file is loaded (the repository `.env` is not merged with a target project's `.env`), and environment variables already set in your shell always take precedence.

## Usage

```sh
skill-linter check path/to/skills          # static + LLM rules
skill-linter check path/to/skills --no-llm # static rules only
skill-linter check path/to/skills --strict # fail on static warnings too
skill-linter stats path/to/skills          # 3-stage token budgets
skill-linter rules                         # list all built-in rules
```

## Development

Run the test suite from the repository root:

```sh
just test
# or: uv run --project linter pytest -v
```

## Uninstall

```sh
uv tool uninstall skill-linter
# or from the repository root: just uninstall
```
