set dotenv-load

# Show available recipes
help:
    @just --list

# Lint skills with static and LLM semantic rules (reads LLM_* from .env; set SKILL_LINTER_DISABLE_LLM=1 to skip LLM rules)
lint path="skills" format="text":
    uv run --project linter skill-linter check {{quote(path)}} --format {{quote(format)}}

# Lint skills and fail on warnings as well as errors
lint-fail-fast path="skills" format="text":
    uv run --project linter skill-linter check {{quote(path)}} --strict --format {{quote(format)}}

# Lint skills with static deterministic rules only (no LLM calls)
lint-static path="skills" format="text":
    uv run --project linter skill-linter check {{quote(path)}} --no-llm --format {{quote(format)}}

# Measure 3-stage progressive-loading token budgets for skills
stats path="skills" format="text":
    uv run --project linter skill-linter stats {{quote(path)}} --format {{quote(format)}}

# List all built-in static and LLM linter rules
rules:
    uv run --project linter skill-linter rules

# Run unit tests
test:
    uv run --project linter pytest -v

# Run unit tests and fail-fast skill linting (read-only)
check path="skills": test (lint-fail-fast path)

# Install skill-linter globally in editable mode via uv (~/.local/bin/skill-linter)
install:
    uv tool install --editable ./linter --force

# Uninstall the globally installed skill-linter CLI from uv
uninstall:
    uv tool uninstall skill-linter
