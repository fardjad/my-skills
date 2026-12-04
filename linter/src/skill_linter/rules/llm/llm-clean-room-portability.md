---
id: llm-clean-room-portability
default_severity: warn
description: "LLM: Skill avoids undeclared laptop/OS assumptions and shared temp-file concurrency hazards."
# Inspired by Uber Engineering, "How Uber Evals 1 Million Agent Skill Invocations a Month" (https://www.uber.com/nl/en/blog/optimizing-ubers-agent-skills/)
---

Check for genuine hidden author-machine or concurrency assumptions: OS-specific tools (e.g. `pbcopy`, `osascript`, `/opt/homebrew`) not declared in compatibility, assumed pre-cloned repos or local caches, or shared fixed temp file paths (in `/tmp` or working directory) that would collide across concurrent sessions.

- Ignore clearly marked placeholder examples.
- `pass` when prerequisites are declared and no genuine host-specific or collision hazards exist. Do NOT nitpick minor runtime version numbers (e.g. "Python 3" vs "Python 3.7+"), standard launchers like `python3`, or optional environment variable overrides.
