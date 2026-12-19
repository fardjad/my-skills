import type { Decision } from "./decisions.ts";
import type { Diagram } from "./diagrams.ts";
import type {
  BuildReport,
  DiscoverySource,
  ExecutablePlan,
  GlossaryTerm,
  PageDocument,
  PhaseId,
} from "./workspace.ts";
import { ALL_PHASES } from "./workspace.ts";

export type ArtifactKind =
  | "page"
  | "decision"
  | "diagram"
  | "glossary"
  | "sources"
  | "plan"
  | "report";

/**
 * Uniform deterministic artifact address across an entire Initiative:
 * - `page:<slug>`
 * - `decision:<id>`
 * - `diagram:<id>`
 * - `glossary`
 * - `sources`
 * - `plan`
 * - `report`
 */
export type ArtifactId = string;

export type DependencyEdgeKind = "explicit" | "reference" | "phase-flow";

export interface ArtifactEdge {
  readonly from: ArtifactId;
  readonly to: ArtifactId;
  readonly kind: DependencyEdgeKind;
  readonly reason: string;
}

export interface ArtifactBaselineEntry {
  readonly contentHash: string;
  /** Hashes of direct & transitive upstream dependencies observed when this artifact was last saved/reconciled. */
  readonly reconciledInputs: Readonly<Record<ArtifactId, string>>;
  readonly updatedAt: string;
}

export interface DependencyBaseline {
  readonly version: 1;
  readonly artifacts: Readonly<Record<ArtifactId, ArtifactBaselineEntry>>;
}

export interface StaleReason {
  readonly upstreamId: ArtifactId;
  readonly upstreamLabel: string;
  readonly upstreamPhase: PhaseId;
  readonly edgeKind: DependencyEdgeKind;
  readonly reason: string;
}

export interface ArtifactDriftNode {
  readonly id: ArtifactId;
  readonly kind: ArtifactKind;
  readonly phase: PhaseId;
  readonly label: string;
  readonly contentHash: string;
  readonly drifted: boolean;
  readonly directUpstreams: readonly ArtifactId[];
  readonly directDownstreams: readonly ArtifactId[];
  readonly staleReasons: readonly StaleReason[];
}

export interface InitiativeDriftReport {
  readonly nodes: readonly ArtifactDriftNode[];
  readonly edges: readonly ArtifactEdge[];
  readonly totalCount: number;
  readonly freshCount: number;
  readonly driftedCount: number;
  readonly driftedByPhase: Readonly<Record<PhaseId, number>>;
}

export interface DependencyEvaluationInput {
  readonly pages: readonly PageDocument[];
  readonly sources: readonly DiscoverySource[];
  readonly decisions: readonly Decision[];
  readonly glossary: readonly GlossaryTerm[];
  readonly diagrams: readonly Diagram[];
  readonly plan: ExecutablePlan | null;
  readonly report: BuildReport | null;
}

export function pageArtifactId(slug: string): ArtifactId {
  return `page:${slug}`;
}

export function decisionArtifactId(id: string): ArtifactId {
  return `decision:${id}`;
}

export function diagramArtifactId(id: string): ArtifactId {
  return `diagram:${id}`;
}

export function emptyDependencyBaseline(): DependencyBaseline {
  return { version: 1, artifacts: {} };
}

/**
 * Pure, runtime-agnostic deterministic 64-bit FNV-1a hex fingerprint.
 * Uses only JS primitives so `src/model/` stays completely free of I/O or runtime imports.
 */
export function fingerprintText(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

interface RawArtifactNode {
  readonly id: ArtifactId;
  readonly kind: ArtifactKind;
  readonly phase: PhaseId;
  readonly label: string;
  readonly contentHash: string;
}

function collectArtifacts(input: DependencyEvaluationInput): readonly RawArtifactNode[] {
  const nodes: RawArtifactNode[] = [];

  nodes.push({
    id: "sources",
    kind: "sources",
    phase: "discover",
    label: "Discovery Sources",
    contentHash: fingerprintText(
      JSON.stringify(
        input.sources.map((s) => ({
          id: s.id,
          title: s.title,
          kind: s.kind,
          content: s.content,
          url: s.url ?? "",
        })),
      ),
    ),
  });

  for (const p of input.pages) {
    nodes.push({
      id: pageArtifactId(p.slug),
      kind: "page",
      phase: p.phase,
      label: p.title,
      contentHash: fingerprintText(
        JSON.stringify({
          title: p.title,
          summary: p.summary,
          docType: p.docType,
          parentSlug: p.parentSlug ?? "",
          dependsOn: p.dependsOn ?? [],
          body: p.body.trim(),
        }),
      ),
    });
  }

  for (const d of input.decisions) {
    nodes.push({
      id: decisionArtifactId(d.id),
      kind: "decision",
      phase: d.linkedPhases[0] ?? "discuss",
      label: `${d.id}: ${d.title}`,
      contentHash: fingerprintText(
        JSON.stringify({
          title: d.title,
          verdict: d.verdict,
          rationale: d.rationale,
          reversalCost: d.reversalCost,
          dependsOn: d.dependsOn,
        }),
      ),
    });
  }

  for (const diag of input.diagrams) {
    nodes.push({
      id: diagramArtifactId(diag.id),
      kind: "diagram",
      phase: diag.phase,
      label: diag.title,
      contentHash: fingerprintText(
        JSON.stringify({
          title: diag.title,
          description: diag.description,
          kind: diag.kind,
          svgSpec: diag.svgSpec ?? null,
          mermaidSource: diag.mermaidSource ?? "",
        }),
      ),
    });
  }

  nodes.push({
    id: "glossary",
    kind: "glossary",
    phase: "model",
    label: "Living Glossary",
    contentHash: fingerprintText(
      JSON.stringify(
        input.glossary.map((g) => ({
          id: g.id,
          area: g.area,
          term: g.term,
          definition: g.definition,
          aliases: g.aliases ?? [],
        })),
      ),
    ),
  });

  if (input.plan) {
    nodes.push({
      id: "plan",
      kind: "plan",
      phase: "plan",
      label: input.plan.title || "Executable Plan Spec",
      contentHash: fingerprintText(
        JSON.stringify({
          title: input.plan.title,
          intent: input.plan.intent,
          constraints: input.plan.constraints,
          invariants: input.plan.invariants,
          steps: input.plan.steps.map((s) => ({
            id: s.id,
            title: s.title,
            description: s.description,
          })),
          checks: input.plan.checks,
          measures: input.plan.measures,
        }),
      ),
    });
  }

  if (input.report) {
    nodes.push({
      id: "report",
      kind: "report",
      phase: "report",
      label: "Post-Build Report",
      contentHash: fingerprintText(
        JSON.stringify({
          status: input.report.status,
          summary: input.report.summary,
          builtItems: input.report.builtItems,
          checkResults: input.report.checkResults,
          blockers: input.report.blockers,
          deviations: input.report.deviations,
          remainingWork: input.report.remainingWork,
          machineryImprovements: input.report.machineryImprovements,
        }),
      ),
    });
  }

  return nodes;
}

const PHASE_ORDER: Readonly<Record<PhaseId, number>> = {
  discover: 0,
  discuss: 1,
  model: 2,
  plan: 3,
  report: 4,
};

function extractMarkdownReferences(
  body: string,
  knownIds: ReadonlySet<ArtifactId>,
): readonly { readonly id: ArtifactId; readonly reason: string }[] {
  const refs: { id: ArtifactId; reason: string }[] = [];
  const seen = new Set<string>();

  const add = (id: ArtifactId, reason: string) => {
    if (!knownIds.has(id) || seen.has(id)) return;
    seen.add(id);
    refs.push({ id, reason });
  };

  for (const match of body.matchAll(/\[\[diagram:([a-zA-Z0-9._-]+)\]\]/g)) {
    if (match[1]) add(diagramArtifactId(match[1]), `Embeds diagram ${match[1]}`);
  }

  for (const match of body.matchAll(/\]\((?:page:|#page:)([a-zA-Z0-9._-]+)\)/g)) {
    if (match[1]) add(pageArtifactId(match[1]), `Links to page ${match[1]}`);
  }

  for (const match of body.matchAll(/\b(DEC-\d{2,4})\b/g)) {
    if (match[1]) add(decisionArtifactId(match[1]), `References decision ${match[1]}`);
  }

  return refs;
}

/**
 * Deterministically builds the cross-phase dependency graph from:
 * 1. Explicit `dependsOn` links on Decisions and PageDocuments
 * 2. Content references (`page:<slug>`, `[[diagram:<id>]]`, `DEC-xxx`)
 * 3. Playbook phase-flow rules (Discover -> Discuss -> Model -> Plan -> Report)
 *
 * Cycles are prevented deterministically: phase-flow edges only point strictly forward in phase order,
 * and reference edges from an index page to a child page under it never create a cycle with `parentSlug`.
 */
export function buildArtifactDependencyGraph(input: DependencyEvaluationInput): {
  readonly rawNodes: readonly RawArtifactNode[];
  readonly edges: readonly ArtifactEdge[];
} {
  const rawNodes = collectArtifacts(input);
  const nodeById = new Map(rawNodes.map((n) => [n.id, n]));
  const knownIds = new Set(nodeById.keys());
  const edgeMap = new Map<string, ArtifactEdge>();

  const addEdge = (from: ArtifactId, to: ArtifactId, kind: DependencyEdgeKind, reason: string) => {
    if (from === to) return;
    if (!knownIds.has(from) || !knownIds.has(to)) return;
    const key = `${from}->${to}`;
    const existing = edgeMap.get(key);
    // Prefer higher-specificity edge kind: explicit > reference > phase-flow
    const priority: Record<DependencyEdgeKind, number> = {
      explicit: 3,
      reference: 2,
      "phase-flow": 1,
    };
    if (!existing || priority[kind] > priority[existing.kind]) {
      edgeMap.set(key, { from, to, kind, reason });
    }
  };

  // 1. Explicit decision dependencies
  for (const d of input.decisions) {
    const targetId = decisionArtifactId(d.id);
    for (const dep of d.dependsOn) {
      addEdge(decisionArtifactId(dep), targetId, "explicit", `Decision depends on ${dep}`);
    }
  }

  // 2. Explicit page dependencies, parent/child structure, and Markdown references
  for (const p of input.pages) {
    const thisId = pageArtifactId(p.slug);
    for (const dep of p.dependsOn ?? []) {
      const normalized = dep.includes(":") ? dep : knownIds.has(pageArtifactId(dep)) ? pageArtifactId(dep) : dep;
      addEdge(normalized, thisId, "explicit", `Explicit dependency on ${dep}`);
    }

    // If this page is a child of a parent index page, the parent index depends on changes to its children
    // (skip creating the reverse edge so parent <-> child never cycles).
    if (p.parentSlug) {
      const parentId = pageArtifactId(p.parentSlug);
      addEdge(thisId, parentId, "explicit", `Child document of ${p.parentSlug}`);
    }

    const refs = extractMarkdownReferences(p.body, knownIds);
    for (const ref of refs) {
      // Avoid parent -> child -> parent cycle when a child page has a "Back to [Parent](page:...)" link
      if (p.parentSlug && ref.id === pageArtifactId(p.parentSlug)) continue;
      const upstreamNode = nodeById.get(ref.id);
      const thisNode = nodeById.get(thisId);
      if (!upstreamNode || !thisNode) continue;
      // Only link from same or earlier phase so reverse back-links do not form cycles
      if (PHASE_ORDER[upstreamNode.phase] <= PHASE_ORDER[thisNode.phase]) {
        addEdge(ref.id, thisId, "reference", ref.reason);
      }
    }
  }

  // 3. Deterministic phase-flow dependencies across the initiative
  const pagesByPhase = (phase: PhaseId) =>
    input.pages.filter((p) => p.phase === phase && !p.parentSlug);

  const discoverRoots = pagesByPhase("discover");
  const discussRoots = pagesByPhase("discuss");
  const modelRoots = pagesByPhase("model");
  const planRoots = pagesByPhase("plan");
  const reportRoots = pagesByPhase("report");

  // Discovery sources feed root Discover documents
  if (input.sources.length > 0) {
    for (const p of discoverRoots) {
      addEdge("sources", pageArtifactId(p.slug), "phase-flow", "Discovery sources inform discovery documents");
    }
  }

  // Problem brief feeds Hypotheses/Measures in Discover
  const problemBriefs = discoverRoots.filter((p) => p.docType === "problem-brief");
  const solutionDocs = discoverRoots.filter((p) => p.docType === "hypotheses-measures");
  for (const pb of problemBriefs) {
    for (const sol of solutionDocs) {
      addEdge(
        pageArtifactId(pb.slug),
        pageArtifactId(sol.slug),
        "phase-flow",
        "Problem framing drives solution direction & measures",
      );
    }
  }

  // Discover root documents -> Discuss root documents & Decisions
  for (const src of discoverRoots) {
    const fromId = pageArtifactId(src.slug);
    for (const dst of discussRoots) {
      addEdge(fromId, pageArtifactId(dst.slug), "phase-flow", "Discover framing feeds Discuss tradeoffs");
    }
  }

  // Discuss root documents & Decisions -> Model root documents
  for (const src of discussRoots) {
    const fromId = pageArtifactId(src.slug);
    for (const dst of modelRoots) {
      addEdge(fromId, pageArtifactId(dst.slug), "phase-flow", "Tradeoffs shape Model & Design");
    }
  }
  for (const d of input.decisions) {
    const fromId = decisionArtifactId(d.id);
    for (const dst of discussRoots) {
      if (dst.docType === "decision-log") {
        addEdge(fromId, pageArtifactId(dst.slug), "phase-flow", "Living decision reflected in Decision Log");
      }
    }
    if (d.reversalCost === "hard") {
      for (const dst of modelRoots) {
        addEdge(fromId, pageArtifactId(dst.slug), "phase-flow", `One-way decision ${d.id} constrains Model & Design`);
      }
    }
  }

  // Discover measures, Decisions, Model root documents, Diagrams, and Glossary -> Plan doc & structured Plan
  const planTargets: ArtifactId[] = [
    ...planRoots.map((p) => pageArtifactId(p.slug)),
    ...(input.plan ? ["plan"] : []),
  ];

  for (const target of planTargets) {
    for (const sol of solutionDocs) {
      addEdge(pageArtifactId(sol.slug), target, "phase-flow", "Hypotheses & measures must carry into Executable Plan");
    }
    for (const m of modelRoots) {
      addEdge(pageArtifactId(m.slug), target, "phase-flow", "Model & Architecture boundaries compile into Plan");
    }
    for (const d of input.decisions) {
      if (d.reversalCost === "hard") {
        addEdge(decisionArtifactId(d.id), target, "phase-flow", `One-way decision ${d.id} constrains Executable Plan`);
      }
    }
    if (input.glossary.length > 0) {
      addEdge("glossary", target, "phase-flow", "Ubiquitous language aligns Executable Plan");
    }
  }

  // Plan doc -> structured Plan (if both exist)
  if (input.plan) {
    for (const p of planRoots) {
      addEdge(pageArtifactId(p.slug), "plan", "phase-flow", "Executable Plan doc syncs with structured plan spec");
    }
  }

  // Plan -> Report doc & structured Report
  const reportTargets: ArtifactId[] = [
    ...reportRoots.map((p) => pageArtifactId(p.slug)),
    ...(input.report ? ["report"] : []),
  ];
  for (const target of reportTargets) {
    if (input.plan) {
      addEdge("plan", target, "phase-flow", "Build report evaluates against Executable Plan");
    }
    for (const p of planRoots) {
      addEdge(pageArtifactId(p.slug), target, "phase-flow", "Build report maps to Plan spec");
    }
  }

  return { rawNodes, edges: Array.from(edgeMap.values()) };
}

function collectTransitiveUpstreams(
  startId: ArtifactId,
  incomingByNode: ReadonlyMap<ArtifactId, readonly ArtifactEdge[]>,
): readonly { readonly id: ArtifactId; readonly edge: ArtifactEdge }[] {
  const result: { id: ArtifactId; edge: ArtifactEdge }[] = [];
  const visited = new Set<ArtifactId>([startId]);
  const queue: ArtifactId[] = [startId];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const incoming = incomingByNode.get(cur) ?? [];
    for (const edge of incoming) {
      if (visited.has(edge.from)) continue;
      visited.add(edge.from);
      result.push({ id: edge.from, edge });
      queue.push(edge.from);
    }
  }
  return result;
}

/**
 * Deterministically evaluates freshness/drift for every artifact in an Initiative against its stored baseline.
 * If an artifact has never been baselined yet, it is treated as in-sync until an upstream changes after baseline init.
 */
export function evaluateDependencyDrift(
  input: DependencyEvaluationInput,
  baseline: DependencyBaseline,
): InitiativeDriftReport {
  const { rawNodes, edges } = buildArtifactDependencyGraph(input);
  const nodeById = new Map(rawNodes.map((n) => [n.id, n]));
  const incomingByNode = new Map<ArtifactId, ArtifactEdge[]>();
  const outgoingByNode = new Map<ArtifactId, ArtifactEdge[]>();

  for (const edge of edges) {
    const inc = incomingByNode.get(edge.to) ?? [];
    inc.push(edge);
    incomingByNode.set(edge.to, inc);

    const out = outgoingByNode.get(edge.from) ?? [];
    out.push(edge);
    outgoingByNode.set(edge.from, out);
  }

  const driftedByPhase: Record<PhaseId, number> = {
    discover: 0,
    discuss: 0,
    model: 0,
    plan: 0,
    report: 0,
  };

  const stalePageIds = new Set(
    input.pages.filter((p) => p.status === "stale").map((p) => pageArtifactId(p.slug)),
  );
  const staleDecisionIds = new Set(
    input.decisions.filter((d) => d.status === "stale").map((d) => decisionArtifactId(d.id)),
  );

  const nodes: ArtifactDriftNode[] = rawNodes.map((raw) => {
    const baseEntry = baseline.artifacts[raw.id];
    const directIn = incomingByNode.get(raw.id) ?? [];
    const directOut = outgoingByNode.get(raw.id) ?? [];
    const staleReasons: StaleReason[] = [];

    if (stalePageIds.has(raw.id) || staleDecisionIds.has(raw.id)) {
      staleReasons.push({
        upstreamId: raw.id,
        upstreamLabel: raw.label,
        upstreamPhase: raw.phase,
        edgeKind: "explicit",
        reason: "Marked stale — needs review and update",
      });
    }

    if (baseEntry) {
      const upstreams = collectTransitiveUpstreams(raw.id, incomingByNode);
      for (const { id: upId, edge } of upstreams) {
        const upNode = nodeById.get(upId);
        if (!upNode) continue;
        const recordedHash = baseEntry.reconciledInputs[upId];
        if (recordedHash !== undefined && recordedHash !== upNode.contentHash) {
          staleReasons.push({
            upstreamId: upId,
            upstreamLabel: upNode.label,
            upstreamPhase: upNode.phase,
            edgeKind: edge.kind,
            reason: edge.reason,
          });
        } else if (recordedHash === undefined && baseline.artifacts[upId]) {
          // A brand-new upstream artifact appeared after this artifact was last reconciled
          staleReasons.push({
            upstreamId: upId,
            upstreamLabel: upNode.label,
            upstreamPhase: upNode.phase,
            edgeKind: edge.kind,
            reason: `New upstream dependency: ${edge.reason}`,
          });
        }
      }
    }

    const drifted = staleReasons.length > 0;
    if (drifted) {
      driftedByPhase[raw.phase] += 1;
    }

    return {
      id: raw.id,
      kind: raw.kind,
      phase: raw.phase,
      label: raw.label,
      contentHash: raw.contentHash,
      drifted,
      directUpstreams: directIn.map((e) => e.from),
      directDownstreams: directOut.map((e) => e.to),
      staleReasons,
    };
  });

  const driftedCount = nodes.filter((n) => n.drifted).length;
  return {
    nodes,
    edges,
    totalCount: nodes.length,
    freshCount: nodes.length - driftedCount,
    driftedCount,
    driftedByPhase,
  };
}

/**
 * Produces an updated DependencyBaseline after saving/reconciling specific artifact IDs.
 * - Any artifact NOT yet in the baseline is initialized at the current hashes (prevents false drift on first load).
 * - Each `reconciledIds` entry updates both its own `contentHash` AND snapshots its current upstream hashes,
 *   while all OTHER (downstream) artifacts keep their previously recorded upstream hashes so they immediately detect drift.
 */
export function recordArtifactBaseline(
  input: DependencyEvaluationInput,
  previous: DependencyBaseline,
  reconciledIds: readonly ArtifactId[],
  now: string,
): DependencyBaseline {
  const { rawNodes, edges } = buildArtifactDependencyGraph(input);
  const nodeById = new Map(rawNodes.map((n) => [n.id, n]));
  const incomingByNode = new Map<ArtifactId, ArtifactEdge[]>();
  for (const edge of edges) {
    const inc = incomingByNode.get(edge.to) ?? [];
    inc.push(edge);
    incomingByNode.set(edge.to, inc);
  }

  const snapshotUpstreamsFor = (id: ArtifactId): Record<ArtifactId, string> => {
    const upstreams = collectTransitiveUpstreams(id, incomingByNode);
    const map: Record<ArtifactId, string> = {};
    for (const { id: upId } of upstreams) {
      const upNode = nodeById.get(upId);
      if (upNode) map[upId] = upNode.contentHash;
    }
    return map;
  };

  const reconciledSet = new Set(reconciledIds);
  const nextArtifacts: Record<ArtifactId, ArtifactBaselineEntry> = {};

  for (const raw of rawNodes) {
    const prev = previous.artifacts[raw.id];
    if (!prev || reconciledSet.has(raw.id)) {
      nextArtifacts[raw.id] = {
        contentHash: raw.contentHash,
        reconciledInputs: snapshotUpstreamsFor(raw.id),
        updatedAt: now,
      };
    } else {
      nextArtifacts[raw.id] = {
        contentHash: raw.contentHash,
        reconciledInputs: prev.reconciledInputs,
        updatedAt: prev.updatedAt,
      };
    }
  }

  return {
    version: 1,
    artifacts: nextArtifacts,
  };
}

export function listDriftedArtifactsInPhaseOrder(
  report: InitiativeDriftReport,
): readonly ArtifactDriftNode[] {
  const phaseRank = new Map(ALL_PHASES.map((p, idx) => [p, idx]));
  return report.nodes
    .filter((n) => n.drifted)
    .sort((a, b) => (phaseRank.get(a.phase) ?? 99) - (phaseRank.get(b.phase) ?? 99));
}
