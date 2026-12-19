---
slug: 01-problem-brief
type: problem-brief
phase: discover
status: approved
order: 10
title: Problem Brief & Current Reality
summary: Why linear chat threads and flat plan.md files fail on non-trivial
  software work, who is affected, and verified repo baseline evidence.
guidance: Ground the problem in evidence before proposing solutions. Capture
  constraints, non-goals, and existing codebase reality.
updatedAt: 2026-12-19T19:56:10.824Z
---

## Problem Statement

Collaborating with coding agents through linear chat windows or flat `plan.md` files breaks down on non-trivial software engineering work:
- **Scattered context**: Open questions, tradeoffs, assumptions, and domain definitions get buried across long chat threads and are lost between sessions.
- **Weak visual & review ergonomics**: Plain Markdown cannot comfortably express interactive diagrams, visual annotations, inline comment queues, or structured decision tracking with staleness alerts.
- **Review control collapse**: Humans either spend excessive time reconstructing state across turns or rubber-stamp output ("YOLO LGTM") instead of reviewing high-leverage domain models, invariants, and architectural boundaries.
- **No post-build feedback loop**: When implementation drifts or hits recurring failure modes, lessons stay in chat transcripts instead of feeding back into durable checks, glossary rules, and project machinery.

## Who Is Affected & Current Failure Modes

- **Engineers collaborating with agents**: Struggle to keep multiple concurrent initiatives organized, challenge hidden assumptions systematically, and batch feedback asynchronously instead of interrupting the agent message-by-message.
- **Implementing agents**: Receive ambiguous, under-constrained prose specs instead of falsifiable invariants, explicit one-way-door decisions, and deterministic verification commands.

## Current Reality & Verified Repo Evidence

- **Baseline problem & motivation**: Captured in `DESIGN.md:6-17` — linear chat and flat `plan.md` files lose context, lack interactive visuals/inline component comments, and cause reviewers to lose control on non-trivial work.
- **Skill repository home**: Lives under `skills/software-atelier/` in `my-skills` alongside sibling skills, with `SKILL.md:1-60` as the agent entrypoint and `THIRD_PARTY_LICENSES.md:1-30` attributing Matt Pocock's MIT-licensed `domain-modeling` and `grilling` guides.
- **Existing multi-harness usage**: Engineers already work across multiple coding harnesses (OMP, Claude Desktop, Claude Code) and multiple concurrent repositories; standalone prompt-only techniques (`references/grilling.md`, `references/domain-modeling.md`) were disconnected from live project artifacts and decision state until wired to structured state.
- **Existing codebase baseline (v1 in progress)**:
  - Domain model & Playbook engine: `src/model/workspace.ts`, `src/model/decisions.ts`, `src/model/templates.ts`, `src/model/playbook.ts`.
  - Application boundary & ports: `src/application/atelier-service.ts`, `src/application/ports/workspace-repository.ts`.
  - Persistence & CLI boundary: `src/infrastructure/persistence/filesystem-workspace-repository.ts`, `src/cli.ts`.
  - Interactive client & Hono SSE server: `src/infrastructure/web/server.ts`, `src/infrastructure/web/client/App.tsx`.
