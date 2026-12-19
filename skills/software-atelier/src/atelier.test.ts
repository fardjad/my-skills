import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AtelierService } from "./application/atelier-service.ts";
import { InMemoryEventBus } from "./infrastructure/events/in-memory-event-bus.ts";
import { FilesystemWorkspaceRepository } from "./infrastructure/persistence/filesystem-workspace-repository.ts";
import { createAtelierApp } from "./infrastructure/web/server.ts";
import {
  evaluatePhaseCompletion,
  normalizeEnabledPhases,
  propagateDecisionStaleness,
} from "./model/index.ts";

const tempDirs: string[] = [];

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

async function makeTempService() {
  const dir = await mkdtemp(join(tmpdir(), "atelier-test-"));
  tempDirs.push(dir);
  const repo = new FilesystemWorkspaceRepository(dir);
  const events = new InMemoryEventBus();
  const service = new AtelierService(repo, events);
  return { dir, repo, events, service };
}

describe("domain invariants", () => {
  test("normalizeEnabledPhases always keeps discover and plan in canonical order", () => {
    expect(normalizeEnabledPhases(["model"])).toEqual(["discover", "model", "plan"]);
  });

  test("propagateDecisionStaleness marks transitive dependents stale", () => {
    const base = [
      {
        id: "dec-1",
        title: "Root",
        verdict: "A",
        rationale: "",
        reversalCost: "hard" as const,
        status: "accepted" as const,
        dependsOn: [],
        linkedPhases: ["discuss" as const],
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "dec-2",
        title: "Child",
        verdict: "B",
        rationale: "",
        reversalCost: "cheap" as const,
        status: "accepted" as const,
        dependsOn: ["dec-1"],
        linkedPhases: ["model" as const],
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "dec-3",
        title: "Grandchild",
        verdict: "C",
        rationale: "",
        reversalCost: "cheap" as const,
        status: "accepted" as const,
        dependsOn: ["dec-2"],
        linkedPhases: ["plan" as const],
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ];

    const next = propagateDecisionStaleness(base, "dec-1", "2026-01-02T00:00:00.000Z");
    expect(next.find((d) => d.id === "dec-1")?.status).toBe("accepted");
    expect(next.find((d) => d.id === "dec-2")?.status).toBe("stale");
    expect(next.find((d) => d.id === "dec-3")?.status).toBe("stale");
  });
});

describe("AtelierService + FilesystemWorkspaceRepository + HTTP API", () => {
  test("batches queued comments into one signal and completes it", async () => {
    const { service } = await makeTempService();
    await service.init("Test Project", "Ship cleanly");

    await service.addComment({
      phase: "model",
      target: { kind: "diagram-node", id: "diag-context:node-domain", label: "Domain Model" },
      author: "human",
      body: "Split aggregate boundary here",
    });
    await service.addComment({
      phase: "discover",
      target: { kind: "page", id: "discover-overview", label: "Problem & Context" },
      author: "human",
      body: "Add latency SLA measure",
    });

    const signal = await service.flushQueuedComments("workspace");
    expect(signal).not.toBeNull();
    expect(signal?.mode).toBe("batch");
    expect(signal?.items).toHaveLength(2);

    const pending = await service.listPendingSignals("workspace");
    expect(pending).toHaveLength(1);

    const acked = await service.acknowledgeSignal(signal!.id);
    expect(acked.status).toBe("acknowledged");
    expect(acked.acknowledgedAt).toBeTruthy();
    // Claimed signal is no longer returned as pending (prevents duplicate listener pickup)
    expect(await service.listPendingSignals("workspace")).toHaveLength(0);

    await service.completeSignal(signal!.id, "Addressed both comments");
    expect(await service.listPendingSignals("workspace")).toHaveLength(0);
  });

  test("queues and flushes self-dev UI comments separately and supports deletion", async () => {
    const { service } = await makeTempService();
    await service.init();

    const c1 = await service.addComment({
      phase: "discover",
      target: { kind: "ui-element", id: "header", selector: "[data-atelier-component=\"header\"]" },
      author: "human",
      body: "Tighten header padding",
    });
    const c2 = await service.addComment({
      phase: "discover",
      target: { kind: "ui-element", id: "footer", selector: "footer" },
      author: "human",
      body: "Temporary comment to delete",
    });
    await service.addComment({
      phase: "discover",
      target: { kind: "ui-element", id: "nav", selector: "nav" },
      author: "human",
      body: "Highlight active tab underline",
    });

    await service.deleteComment(c2.id);

    // Flushing workspace must NOT consume ui-element comments
    expect(await service.flushQueuedComments("workspace")).toBeNull();

    const sig = await service.flushQueuedComments("self-dev");
    expect(sig).not.toBeNull();
    expect(sig?.mode).toBe("batch");
    expect(sig?.signalTarget).toBe("self-dev");
    expect(sig?.items).toHaveLength(2);
    expect(sig?.items[0]?.action).toBe("self-dev-edit");
    expect(sig?.items[0]?.metadata?.commentId).toBe(c1.id);
    expect(sig?.items[0]?.metadata?.commentStatus).toBe("sent");
    expect(sig?.items[0]?.metadata?.context).toEqual({
      phase: "discover",
      selfDev: true,
    });
  });

  test("HTTP API serves snapshot and emits self-dev signal", async () => {
    const { dir, service, events } = await makeTempService();
    const app = createAtelierApp({
      service,
      events,
      workspaceDir: dir,
      port: 0,
      selfDev: true,
    });

    const snapRes = await app.request("/api/snapshot");
    expect(snapRes.status).toBe(200);
    const snap = (await snapRes.json()) as { selfDev: boolean; config: { enabledPhases: string[] } };
    expect(snap.selfDev).toBe(true);
    expect(snap.config.enabledPhases).toEqual(["discover", "plan"]);

    const sigRes = await app.request("/api/signals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "single",
        signalTarget: "self-dev",
        items: [
          {
            action: "self-dev-edit",
            target: { kind: "ui-element", id: "header", selector: "[data-atelier-component=\"header\"]" },
            message: "Make header more compact",
          },
        ],
      }),
    });
    expect(sigRes.status).toBe(201);
    const pendingSelfDev = await service.listPendingSignals("self-dev");
    expect(pendingSelfDev).toHaveLength(1);

    const regionRes = await app.request("/api/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phase: "model",
        target: {
          kind: "screen-region",
          id: "region-1",
          label: "Area over diagram:node-domain",
          selector: "[data-id=\"node-domain\"]",
          region: {
            x: 100,
            y: 120,
            width: 240,
            height: 90,
            matchedComponents: ["diagram:node-domain", "diagram-card"],
            textExcerpt: "Domain Model · Entities & invariants",
          },
        },
        body: "Clarify invariant ownership here",
        immediate: false,
      }),
    });
    expect(regionRes.status).toBe(201);
    const createdComment = (await regionRes.json()) as { id: string; context?: { phase: string } };
    expect(createdComment.context?.phase).toBe("model");

    // Edit comment body before flushing
    const editRes = await app.request(`/api/comments/${createdComment.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: "Clarify aggregate invariant ownership here" }),
    });
    expect(editRes.status).toBe(200);

    const flushed = await service.flushQueuedComments("workspace");
    expect(flushed?.items[0]?.message).toBe("Clarify aggregate invariant ownership here");
    expect(flushed?.items[0]?.target?.kind).toBe("screen-region");
    expect(flushed?.items[0]?.target?.region?.matchedComponents).toEqual([
      "diagram:node-domain",
      "diagram-card",
    ]);
    expect(flushed?.items[0]?.metadata?.context).toBeDefined();

    // Completing the signal automatically resolves linked comments with resolutionNote
    await service.completeSignal(flushed!.id, "Clarified aggregate boundaries in model");
    const afterSnap = await service.getSnapshot();
    const resolved = afterSnap.comments.find((c) => c.id === createdComment.id);
    expect(resolved?.status).toBe("resolved");
    expect(resolved?.signalId).toBe(flushed!.id);
    expect(resolved?.resolutionNote).toBe("Clarified aggregate boundaries in model");
  });

  test("scaffolds guided hyperagentic starter documents with frontmatter type/phase/status", async () => {
    const { service } = await makeTempService();
    const snap = await service.getSnapshot();
    expect(snap.pages.length).toBeGreaterThanOrEqual(7);
    expect(snap.pages.some((p) => p.docType === "problem-brief" && p.phase === "discover")).toBe(true);
    expect(snap.pages.some((p) => p.docType === "executable-plan" && p.phase === "plan")).toBe(true);
    expect(snap.pages.every((p) => p.status === "seed")).toBe(true);

    const updated = await service.upsertPage({
      slug: "01-problem-brief",
      phase: "discover",
      title: "Problem Brief & Codebase Reality",
      summary: "Grounded in evidence",
      body: "## Problem Statement\n\nConcrete issue.",
    });
    expect(updated.docType).toBe("problem-brief");
    expect(updated.status).toBe("draft");
  });

  test("supports custom document templates persisted in .atelier/templates and creating docs from them", async () => {
    const { service } = await makeTempService();
    const saved = await service.upsertTemplate({
      id: "threat-model",
      label: "Threat Model",
      description: "Security boundaries and mitigations",
      defaultPhase: "model",
      defaultSlug: "08-threat-model",
      defaultOrder: 55,
      defaultTitle: "Security Threat Model",
      defaultSummary: "Trust boundaries and controls",
      guidance: "Enumerate concrete threats and deterministic checks.",
      initialBody: "## Trust Boundaries\n\n- Auth boundary",
      autoScaffold: false,
      blocks: ["guidance-banner", "markdown-sections", "decisions-ledger"],
      actions: [
        {
          id: "grill-threats",
          label: "Grill Threats",
          signalAction: "grill",
          prompt: "Grill this threat model",
        },
      ],
      capabilities: {
        editableMarkdown: true,
        sectionComments: true,
        statusTransitions: ["draft", "review", "approved"],
      },
    });
    expect(saved.source).toBe("custom");

    const snap = await service.getSnapshot();
    const custom = snap.templates.find((t) => t.id === "threat-model");
    expect(custom).toBeDefined();
    expect(custom?.blocks).toEqual([
      "guidance-banner",
      "markdown-sections",
      "decisions-ledger",
    ]);

    const page = await service.createPageFromTemplate({
      templateId: "threat-model",
      title: "API Auth Threat Model",
    });
    expect(page.docType).toBe("threat-model");
    expect(page.phase).toBe("model");
    expect(page.body).toContain("## Trust Boundaries");

    await service.deleteTemplate("threat-model");
    const afterDelete = await service.listTemplates();
    expect(afterDelete.some((t) => t.id === "threat-model")).toBe(false);
  });

  test("instantiates multiple isolated initiatives from a Playbook, evaluates phase completion criteria, and supports page deletion", async () => {
    const { service } = await makeTempService();
    const first = await service.getSnapshot();
    expect(first.playbook.id).toBe("hyperagentic-software");
    expect(first.initiatives).toHaveLength(1);

    const discoverPhase = first.playbook.phases.find((p) => p.id === "discover")!;
    const before = evaluatePhaseCompletion(discoverPhase, {
      phase: "discover",
      pages: first.pages,
      sources: first.sources,
      decisions: first.decisions,
      glossary: first.glossary,
      diagrams: first.diagrams,
      questions: first.questions,
      plan: first.plan,
      report: first.report,
    });
    expect(before.metCount).toBe(1); // no-open-questions met initially
    expect(before.totalCount).toBe(4);

    // Progress Problem Brief & add a source -> completion advances
    await service.upsertPage({
      slug: "01-problem-brief",
      phase: "discover",
      title: "Problem Brief",
      summary: "Grounded",
      body: "## Problem\n\nReal issue",
    });
    await service.addSource({
      title: "Incident doc",
      kind: "note",
      content: "Details",
    });

    const updated = await service.getSnapshot();
    const after = evaluatePhaseCompletion(discoverPhase, {
      phase: "discover",
      pages: updated.pages,
      sources: updated.sources,
      decisions: updated.decisions,
      glossary: updated.glossary,
      diagrams: updated.diagrams,
      questions: updated.questions,
      plan: updated.plan,
      report: updated.report,
    });
    expect(after.metCount).toBe(3);

    // Create & switch to a second initiative; verify isolated pages and deletePage
    const secondCfg = await service.createInitiative({
      title: "Payments v2",
      goal: "Rebuild billing ledger",
      playbookId: "hyperagentic-software",
    });
    const secondSnap = await service.getSnapshot();
    expect(secondSnap.activeInitiativeId).toBe(secondCfg.id);
    expect(secondSnap.initiatives).toHaveLength(2);
    expect(secondSnap.sources).toHaveLength(0);

    await service.deletePage("02-hypotheses-and-measures");
    const afterDel = await service.getSnapshot();
    expect(afterDel.pages.some((p) => p.slug === "02-hypotheses-and-measures")).toBe(false);

    // Switch back to first initiative; its sources and pages remain intact
    await service.switchInitiative(first.activeInitiativeId);
    const backToFirst = await service.getSnapshot();
    expect(backToFirst.sources).toHaveLength(1);
    expect(backToFirst.pages.some((p) => p.slug === "02-hypotheses-and-measures")).toBe(true);
  });

  test("queues text-selection comments globally and isolates workspace vs self-dev queues", async () => {
    const { dir, service, events } = await makeTempService();
    const app = createAtelierApp({
      service,
      events,
      workspaceDir: dir,
      port: 0,
      selfDev: true,
    });

    const wsRes = await app.request("/api/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phase: "discover",
        target: {
          kind: "text-selection",
          id: "sel-1",
          label: '"Zero untracked stale one-way doors"',
          selector: "#page-02-hypotheses-and-measures",
          textSelection: {
            quote: "Zero untracked stale one-way doors",
            pageSlug: "02-hypotheses-and-measures",
            heading: "Quantifiable Measures",
          },
        },
        body: "Clarify how we enforce this automatically",
        immediate: false,
        signalTarget: "workspace",
        context: {
          phase: "discover",
          selfDev: false,
          targetExcerpt: "Zero untracked stale one-way doors",
        },
      }),
    });
    expect(wsRes.status).toBe(201);

    const sdRes = await app.request("/api/comments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phase: "discover",
        target: {
          kind: "text-selection",
          id: "sel-2",
          label: '"Workspace Initiatives"',
          selector: '[data-atelier-component="phase-outline"]',
          textSelection: {
            quote: "Workspace Initiatives",
            containerComponent: "phase-outline",
          },
        },
        body: "Rename header label to Initiatives",
        immediate: false,
        signalTarget: "self-dev",
        context: {
          phase: "discover",
          selfDev: true,
          targetExcerpt: "Workspace Initiatives",
        },
      }),
    });
    expect(sdRes.status).toBe(201);

    const wsSignal = await service.flushQueuedComments("workspace");
    expect(wsSignal?.items).toHaveLength(1);
    expect(wsSignal?.items[0]?.target?.kind).toBe("text-selection");
    expect(wsSignal?.items[0]?.target?.textSelection?.pageSlug).toBe("02-hypotheses-and-measures");

    const sdSignal = await service.flushQueuedComments("self-dev");
    expect(sdSignal?.signalTarget).toBe("self-dev");
    expect(sdSignal?.items).toHaveLength(1);
    expect(sdSignal?.items[0]?.target?.textSelection?.quote).toBe("Workspace Initiatives");
  });
});

describe("deterministic cross-phase dependency graph & drift tracking", () => {
  test("detects transitive downstream drift across phases when Discover changes, and clears after reconciliation", async () => {
    const { service } = await makeTempService();
    await service.init();

    // Baseline all initial artifacts as synced
    const initial = await service.markArtifactsReconciled();
    expect(initial.driftedCount).toBe(0);

    // Save an executable plan and baseline it
    await service.savePlan({
      title: "Build Plan",
      intent: "Ship v1",
      constraints: ["Keep domain pure"],
      invariants: ["0 stale one-way doors"],
      steps: [{ id: "s1", title: "Model", description: "Implement model" }],
      checks: [{ id: "c1", kind: "invariant", description: "Run bun test", command: "bun test" }],
      measures: [{ id: "m1", metric: "Boundary drift", target: "0 violations", timeframe: "every run" }],
      reportInstruction: "Run atelier submit-report",
    });
    await service.markArtifactsReconciled();

    // Mutate an upstream Discover document (Problem Brief)
    await service.upsertPage({
      slug: "01-problem-brief",
      phase: "discover",
      docType: "problem-brief",
      title: "Problem Brief & Current Reality",
      summary: "Updated framing",
      body: "## Problem statement\n\nUpdated concrete failure mode.",
    });

    const afterEdit = await service.getDriftReport();
    const driftedIds = afterEdit.nodes.filter((n) => n.drifted).map((n) => n.id);
    // Downstream Discover (hypotheses-measures), Discuss, Model, Plan doc, and structured Plan all detect drift transitively
    expect(driftedIds).toContain("page:02-hypotheses-and-measures");
    expect(driftedIds).toContain("page:06-executable-plan");
    expect(driftedIds).toContain("plan");
    // The edited upstream itself is NOT drifted
    expect(driftedIds).not.toContain("page:01-problem-brief");

    // Emitting a reconcile signal lists drifted artifacts in phase order
    const sig = await service.emitReconcileSignal();
    expect(sig).not.toBeNull();
    expect(sig?.items[0]?.action).toBe("update-downstream");
    expect(sig?.items[0]?.metadata?.driftedArtifactIds).toContain("plan");

    // Saving a downstream artifact clears its own drift against the new upstream hash
    await service.upsertPage({
      slug: "02-hypotheses-and-measures",
      phase: "discover",
      docType: "hypotheses-measures",
      title: "Solution Direction, Hypotheses & Measures",
      summary: "Reconciled with updated problem brief",
      body: "## Chosen solution bet\n\nAligned with updated failure mode.",
    });
    const afterPartial = await service.getDriftReport();
    expect(
      afterPartial.nodes.find((n) => n.id === "page:02-hypotheses-and-measures")?.drifted,
    ).toBe(false);

    // Marking remaining artifacts synced clears all drift cleanly
    const afterReconcile = await service.markArtifactsReconciled();
    expect(afterReconcile.driftedCount).toBe(0);
  });

  test("tracks content reference dependencies ([[diagram:id]] and page:<slug>)", async () => {
    const { service } = await makeTempService();
    await service.init();

    await service.upsertPage({
      slug: "04-domain-model-and-invariants",
      phase: "model",
      docType: "domain-model",
      title: "DDD Index",
      summary: "Embeds diagram and links child",
      body: "[[diagram:diag-context]]\n\nSee [Model: Playbook](page:04a-model-playbook).",
    });
    await service.upsertPage({
      slug: "04a-model-playbook",
      phase: "model",
      docType: "domain-entity",
      parentSlug: "04-domain-model-and-invariants",
      title: "Model: Playbook",
      summary: "Playbook schema",
      body: "Back to [DDD Index](page:04-domain-model-and-invariants).\n\n## Schema\n\nv1",
    });
    await service.markArtifactsReconciled();

    // Update the embedded diagram -> DDD Index becomes drifted without creating a parent<->child cycle
    await service.upsertDiagram({
      id: "diag-context",
      title: "Updated Context Diagram",
      description: "Changed node",
      phase: "model",
      kind: "mermaid",
      mermaidSource: "flowchart LR\n  A --> B",
    });

    const drift = await service.getDriftReport();
    const dddNode = drift.nodes.find((n) => n.id === "page:04-domain-model-and-invariants");
    expect(dddNode?.drifted).toBe(true);
    expect(dddNode?.staleReasons.some((r) => r.upstreamId === "diagram:diag-context")).toBe(true);
  });

  test("manually marking a document status as stale flags it as drifted so Sync/Fix appears immediately", async () => {
    const { service } = await makeTempService();
    await service.init();
    await service.markArtifactsReconciled();

    await service.upsertPage({
      slug: "01-problem-brief",
      phase: "discover",
      docType: "problem-brief",
      status: "stale",
      title: "Problem Brief & Current Reality",
      summary: "Needs refresh",
      body: "## Problem statement\n\nExisting text.",
    });

    const drift = await service.getDriftReport();
    expect(drift.driftedCount).toBeGreaterThan(0);
    const pbNode = drift.nodes.find((n) => n.id === "page:01-problem-brief");
    expect(pbNode?.drifted).toBe(true);

    const cleared = await service.markArtifactsReconciled(["page:01-problem-brief"]);
    expect(cleared.nodes.find((n) => n.id === "page:01-problem-brief")?.drifted).toBe(false);
  });
});

describe("per-initiative Atelier Impact report (separate from templates)", () => {
  test("computes live workspace telemetry and merges persisted post-ship observations per initiative", async () => {
    const { service } = await makeTempService();
    await service.init();

    // Seed decisions, comments across phases, and a plan measure
    await service.upsertDecision({
      id: "DEC-001",
      title: "Pure core",
      verdict: "Keep model/ dependency-free",
      rationale: "Swappable adapters",
      reversalCost: "hard",
      status: "accepted",
      dependsOn: [],
      linkedPhases: ["model"],
    });
    await service.addComment({
      phase: "model",
      target: { kind: "page", id: "04-domain-model", label: "Domain Model" },
      author: "human",
      body: "Tighten aggregate boundary",
    });
    await service.savePlan({
      title: "Plan",
      intent: "Ship",
      constraints: ["Pure model"],
      invariants: ["0 boundary leaks"],
      steps: [{ id: "s1", title: "Build", description: "Implement" }],
      checks: [{ id: "c1", kind: "fitness-function", description: "bun test", command: "bun test" }],
      measures: [
        {
          id: "m-boundary",
          metric: "Architectural boundary drift",
          target: "0 violations",
          timeframe: "Every run",
        },
      ],
      reportInstruction: "Submit report",
    });
    await service.markArtifactsReconciled();

    const before = await service.getImpactReport();
    expect(before.telemetry.hardDecisionsAccepted).toBe(1);
    expect(before.telemetry.highLeverageSharePercent).toBe(100);
    expect(before.measures.find((m) => m.id === "m-boundary")?.status).toBe("pending");

    // Persist an explicit post-ship observation separate from any DocumentTemplate
    const after = await service.saveImpactReport({
      summary: "Atelier caught boundary drift early and kept all one-way doors settled.",
      recordedMeasures: [
        {
          id: "m-boundary",
          metric: "Architectural boundary drift",
          target: "0 violations",
          observed: "0 forbidden imports across src/model/ and src/application/",
          status: "met",
          evidence: "bun test hexagonal fitness function passed",
        },
      ],
    });
    expect(after.verdict).toBe("validated");
    expect(after.measures.find((m) => m.id === "m-boundary")?.status).toBe("met");

    // Creating a second initiative isolates its Hypothesis Report completely
    await service.createInitiative({ title: "Second Initiative", goal: "Isolated" });
    const other = await service.getImpactReport();
    expect(other.summary).toBe("");
    expect(other.telemetry.decisionsTotal).toBe(0);
  });
});

describe("DEC-008 runtime queue isolation (.atelier/.local/)", () => {
  test("stores ephemeral signals.json and inbox.json under .local/ with .gitignore", async () => {
    const { dir, service } = await makeTempService();
    const config = await service.init();

    const sig = await service.emitSignal({
      mode: "single",
      signalTarget: "workspace",
      items: [{ action: "comment", phase: "discover", message: "Check isolation" }],
    });
    await service.completeSignal(sig.id, "Verified isolation");

    expect(await Bun.file(join(dir, ".local", ".gitignore")).exists()).toBe(true);
    expect(await Bun.file(join(dir, ".local", "signals.json")).exists()).toBe(true);
    expect(
      await Bun.file(join(dir, ".local", "initiatives", config.id, "inbox.json")).exists(),
    ).toBe(true);
    // Legacy root/initiative paths must not be written
    expect(await Bun.file(join(dir, "signals.json")).exists()).toBe(false);
    expect(await Bun.file(join(dir, "initiatives", config.id, "inbox.json")).exists()).toBe(false);
  });
});

describe("executable plan todo list & execute-plan signaling", () => {
  test("preserves completed steps across plan edits, adds new/edited steps as pending, and emits execute-plan signal", async () => {
    const { service } = await makeTempService();
    await service.init();

    await service.savePlan({
      title: "Build v1",
      intent: "Ship cleanly",
      constraints: [],
      invariants: [],
      steps: [
        { id: "step-1", title: "Model", description: "Pure domain" },
        { id: "step-2", title: "Adapter", description: "FS persistence" },
      ],
      checks: [{ id: "c1", kind: "invariant", description: "Run tests", command: "bun test" }],
      measures: [],
      reportInstruction: "Submit report",
    });

    await service.updatePlanStepStatus("step-1", "done", "Verified");

    // Re-saving the plan with an unchanged step-1, modified step-2, and brand-new step-3
    const updated = await service.savePlan({
      title: "Build v1",
      intent: "Ship cleanly",
      constraints: [],
      invariants: [],
      steps: [
        { id: "step-1", title: "Model", description: "Pure domain" },
        { id: "step-2", title: "Adapter", description: "FS persistence with .local/" },
        { id: "step-3", title: "Playbook split", description: "Move built-in templates" },
      ],
      checks: [{ id: "c1", kind: "invariant", description: "Run tests", command: "bun test" }],
      measures: [],
      reportInstruction: "Submit report",
    });

    expect(updated.steps.find((s) => s.id === "step-1")?.status).toBe("done");
    expect(updated.steps.find((s) => s.id === "step-2")?.status).toBe("pending");
    expect(updated.steps.find((s) => s.id === "step-3")?.status).toBe("pending");

    const sig = await service.emitExecutePlanSignal();
    expect(sig?.items[0]?.action).toBe("execute-plan");
    expect(sig?.items[0]?.metadata?.stepIds).toEqual(["step-2", "step-3"]);
  });
});

describe("hexagonal architecture fitness function", () => {
  test("src/model/ does not import application, infrastructure, or concrete playbooks (DEC-012)", async () => {
    const glob = new Bun.Glob("src/model/**/*.ts");
    for await (const file of glob.scan(".")) {
      const text = await Bun.file(file).text();
      expect(text).not.toMatch(/from\s+["'][^"']*\/(application|infrastructure|playbooks)\//);
    }
  });

  test("src/application/ does not import infrastructure", async () => {
    const glob = new Bun.Glob("src/application/**/*.ts");
    for await (const file of glob.scan(".")) {
      const text = await Bun.file(file).text();
      expect(text).not.toMatch(/from\s+["'][^"']*\/infrastructure\//);
    }
  });
});
