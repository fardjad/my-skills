---
slug: 04-c4-c3-components
type: c4-view
phase: model
status: approved
order: 38
parentSlug: 04-c4-architecture
title: "C3: Components"
summary: Internal components inside the application core and web client.
updatedAt: 2026-12-19T22:47:34.044Z
---

Back to [C4 Architecture](page:04-c4-architecture).

## Component diagram

```mermaid
flowchart LR
  subgraph Client [Web Client]
    OUT[PhaseOutline]
    DOC[DocumentCard + MarkdownViewer]
    DIAG[DiagramCanvas]
    CMT[TextSelection + RegionCapture + CommentHighlights]
    ACT[AgentActivityBar]
  end
  subgraph Core [Application & Model]
    SVC[AtelierService]
    DOM[Domain Model & Playbook Rules]
    REPO[WorkspaceRepository Port]
    BUS[EventBus Port]
  end
  DOC --> SVC
  CMT --> SVC
  SVC --> DOM
  SVC --> REPO
  SVC --> BUS
  BUS -.->|SSE| ACT
```

## Component responsibilities

| Component | Responsibility |
| --- | --- |
| `PhaseOutline` | Renders Initiative -> Phase -> Document/Child hierarchy with live search |
| `DocumentCard` & `MarkdownViewer` | Renders Markdown, syntax-highlighted code, inline Mermaid, `[[diagram:id]]` embeds, and `page:` links |
| `TextSelection` / `RegionCapture` | Captures prose selections or frozen-UI screen rectangles and attaches immutable context |
| `AgentActivityBar` | Tracks `pending` (waiting), `acknowledged` (working), and `completed` (finished) signals live |
| `AtelierService` | Enforces invariants across all mutations, decision staleness, comment resolution, and signal claims |

## Interactive Client Components (Complete v1 Inventory)

- **Navigation & Safety**: `PhaseOutline.tsx` (hierarchical tree, `stale` badges, hover delete + multi-select batch deletion), `InitiativeFrontPage.tsx` & `PhaseFrontPage.tsx` (read-only cover-page notices), `ConfirmDialog.tsx` (confirmation modal on all destructive actions).
- **Planning & Execution**: `DocumentCard.tsx` (with `Upstream changed` drift banner), `PlanExecutionPanel.tsx` (interactive Plan Todo checklist, `Execute Remaining` / `Run Step` signals, numbered Domain Invariants, Verification Checks).
- **Effectiveness & Hypotheses**: `ImpactReportView.tsx` (Atelier Impact score ring, phase critique bars, signal pickup latency chart) and `HypothesisDashboardBlock.tsx` (standalone Hypothesis Dashboard with explicit `dataSource` and `extractionTool` rows).
- **Authoring & Feedback**: `MarkdownViewer.tsx`, `DiagramCanvas.tsx`, `TextSelectionCommenter.tsx`, `RegionCommentOverlay.tsx` (`⌘⇧A`), `CommentHighlightsLayer.tsx`, `CommentItem.tsx`, `AgentActivityBar.tsx`, `SelfDevInspector.tsx`.
