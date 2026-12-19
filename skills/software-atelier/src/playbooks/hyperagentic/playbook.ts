import type { Playbook } from "../../model/index.ts";
import { DEFAULT_DOCUMENT_TEMPLATES } from "./templates.ts";

export const DEFAULT_PLAYBOOK_ID = "hyperagentic-software";

export const DEFAULT_HYPERAGENTIC_PLAYBOOK: Playbook = {
  id: DEFAULT_PLAYBOOK_ID,
  name: "Hyperagentic Software Playbook",
  description:
    "Opinionated 5-phase engineering playbook combining problem grounding, reversal-cost decision triage, domain modeling, constraint-first executable plans, and machinery-fixing build reports.",
  version: "1.0.0",
  requiredPhases: ["discover", "plan"],
  highLeveragePhases: ["discuss", "model", "plan"],
  templateDependencies: [
    {
      fromDocType: "hypotheses-measures",
      dependsOnDocType: "problem-brief",
      reason: "Solution direction & measures build on Problem Brief",
    },
  ],
  planCompiler: {
    strategy:
      "Compile all settled Discover, Discuss, and Model documents plus Living Decisions, Glossary, and Diagrams into a self-contained Executable Plan. Frame the plan around intent, falsifiable domain invariants, explicit constraints, hypothesis measures, deterministic verification checks, and the mandatory post-build report contract.",
    outputTemplateId: "executable-plan",
    requiredTemplateIds: [
      "problem-brief",
      "hypotheses-measures",
      "decision-log",
      "domain-model",
      "architecture-boundaries",
    ],
    principles: [
      "Constraints before instructions: give the implementing agent invariants and boundaries rather than micromanaged lines of code.",
      "Checks before inspection: every invariant and boundary needs a deterministic, non-vacuous verification command.",
      "Carry hypothesis measures forward so the built system instruments and proves its outcome.",
      "Require a structured post-build report (`atelier submit-report`) so recurring failures upgrade the machinery.",
    ],
  },
  phases: [
    {
      id: "discover",
      label: "1. Discover",
      shortLabel: "Discover",
      order: 10,
      defaultEnabled: true,
      frontPage: {
        goal: "Keep problem understanding strictly separate from solution direction: first ground the concrete pain and current reality in evidence, then define the chosen solution bet, constraints/non-goals, and quantifiable measures.",
        instructions:
          "Keep Problem Brief strictly problem-only (pain, affected roles, observable baseline facts — zero stack or scoping decisions). Put all solution bets, design constraints, and explicit non-goals in Solution Direction & Measures. Use Grill Phase to catch disguised solution choices.",
        outcomes: [
          "Problem-only brief backed by real codebase files, incidents, or user evidence (no disguised solution choices)",
          "Chosen solution direction with explicit design constraints and non-goals",
          "Quantifiable hypothesis measures that will prove or disprove success after shipping",
        ],
      },
      completionCriteria: [
        {
          id: "discover-problem-brief",
          label: "Problem Brief drafted or approved (problem-only)",
          description:
            "Move the Problem Brief beyond its seed state with concrete pain and baseline evidence — no solution choices.",
          rule: { kind: "doc-type-progressed", docType: "problem-brief", minCount: 1 },
        },
        {
          id: "discover-hypotheses",
          label: "Solution Direction, constraints & quantifiable measures defined",
          description:
            "Record the chosen bet, design constraints/non-goals, and how we will prove or disprove it after shipping.",
          rule: { kind: "doc-type-progressed", docType: "hypotheses-measures", minCount: 1 },
        },
        {
          id: "discover-sources",
          label: "At least one grounded source or evidence item captured",
          rule: { kind: "has-sources", minCount: 1 },
        },
        {
          id: "discover-questions",
          label: "No open discovery questions remaining",
          rule: { kind: "no-open-questions" },
        },
      ],
    },
    {
      id: "discuss",
      label: "2. Discuss & Decide",
      shortLabel: "Discuss",
      order: 20,
      defaultEnabled: false,
      frontPage: {
        goal: "Surface hidden assumptions, grill open design branches, and settle tradeoffs. Triage by reversal cost: move fast on cheap defaults, slow down on one-way doors.",
        instructions:
          "Record verdicts in place with explicit `dependsOn` links so upstream changes automatically flag stale downstream decisions.",
        outcomes: [
          "One-way doors (schemas, external contracts, auth, invariants) explicitly decided",
          "Living verdicts recorded in place with dependency staleness tracking",
          "Design-tree grilling frontier exhausted with no unexamined assumptions",
        ],
      },
      completionCriteria: [
        {
          id: "discuss-log",
          label: "Decision Log document drafted or approved",
          rule: { kind: "doc-type-progressed", docType: "decision-log", minCount: 1 },
        },
        {
          id: "discuss-decisions",
          label: "Structured verdicts recorded with zero stale dependencies",
          rule: { kind: "no-stale-decisions", minCount: 1 },
        },
        {
          id: "discuss-questions",
          label: "No open decision questions remaining",
          rule: { kind: "no-open-questions" },
        },
      ],
    },
    {
      id: "model",
      label: "3. Model & Design",
      shortLabel: "Model",
      order: 30,
      defaultEnabled: false,
      frontPage: {
        goal: "Shape the domain model, ubiquitous language, and architectural boundaries. This is where human review has the highest leverage.",
        instructions:
          "Keep the domain model technology-agnostic, state invariants as falsifiable rules, and capture per-area bounded-context terms in the living glossary.",
        outcomes: [
          "Canonical entities, aggregates, value objects, and falsifiable domain invariants",
          "Per-area bounded-context glossary free of implementation jargon",
          "Interactive system/domain diagrams and executable architectural fitness rules",
        ],
      },
      completionCriteria: [
        {
          id: "model-domain-doc",
          label: "Domain Model & Invariants document drafted or approved",
          rule: { kind: "doc-type-progressed", docType: "domain-model", minCount: 1 },
        },
        {
          id: "model-boundaries-doc",
          label: "Use Cases & Boundaries document drafted or approved",
          rule: { kind: "doc-type-progressed", docType: "architecture-boundaries", minCount: 1 },
        },
        {
          id: "model-glossary",
          label: "Ubiquitous language captured (≥ 1 glossary term)",
          rule: { kind: "has-glossary-terms", minCount: 1 },
        },
        {
          id: "model-diagrams",
          label: "At least one system or domain diagram authored",
          rule: { kind: "has-diagrams", minCount: 1 },
        },
      ],
    },
    {
      id: "plan",
      label: "4. Plan",
      shortLabel: "Plan",
      order: 40,
      defaultEnabled: true,
      frontPage: {
        goal: "Compile all settled context into a self-contained, executable build specification framed around intent, constraints, invariants, and deterministic verification checks.",
        instructions:
          "Use Compile Executable Plan to synthesize upstream documents according to this Playbook's plan compiler rules, then review invariants and checks before handoff.",
        outcomes: [
          "Constraints before instructions; deterministic checks before manual inspection",
          "Ordered vertical slices carrying hypothesis instrumentation forward",
          "Mandatory post-build report contract wired for the implementing agent",
        ],
      },
      completionCriteria: [
        {
          id: "plan-doc",
          label: "Executable Plan document drafted or approved",
          rule: { kind: "doc-type-progressed", docType: "executable-plan", minCount: 1 },
        },
        {
          id: "plan-checks",
          label: "Structured plan contains deterministic verification checks",
          rule: { kind: "has-plan-checks", minCount: 1 },
        },
        {
          id: "plan-questions",
          label: "No open planning questions remaining",
          rule: { kind: "no-open-questions" },
        },
      ],
    },
    {
      id: "report",
      label: "5. Report & Iterate",
      shortLabel: "Report",
      order: 50,
      defaultEnabled: false,
      frontPage: {
        goal: "Review what was actually built against the plan and hypothesis measures. When something drifts or fails, fix the machinery (permanent rules, glossary, fitness checks), not just the output.",
        instructions:
          "Inspect the implementing agent's build report, resolve deviations, and trigger Fix the Machinery for any recurring defect class.",
        outcomes: [
          "Verification check results and hypothesis instrumentation confirmed",
          "Deviations, blockers, and remaining work explicitly accounted for",
          "Machinery improvements encoded so the failure class cannot recur",
        ],
      },
      completionCriteria: [
        {
          id: "report-submitted",
          label: "Post-build report submitted by implementing agent",
          rule: { kind: "report-submitted" },
        },
        {
          id: "report-doc",
          label: "Build Report & Machinery document reviewed",
          rule: { kind: "doc-type-progressed", docType: "build-report", minCount: 1 },
        },
      ],
    },
  ],
  templates: DEFAULT_DOCUMENT_TEMPLATES,
  source: "builtin",
};

export const BUILTIN_PLAYBOOKS: readonly Playbook[] = [DEFAULT_HYPERAGENTIC_PLAYBOOK];
