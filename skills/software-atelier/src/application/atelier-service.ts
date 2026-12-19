import {
  type ArtifactId,
  type BuildReport,
  type Comment,
  type CommentTarget,
  type Decision,
  decisionArtifactId,
  type Diagram,
  diagramArtifactId,
  type DiscoverySource,
  type DocumentStatus,
  type DocumentTemplate,
  type DocumentType,
  evaluateDependencyDrift,
  type EvaluatedImpactReport,
  type ExecutablePlan,
  type GlossaryTerm,
  type ImpactReportDocument,
  type ImpactVerdict,
  type RecordedImpactMeasure,
  type InboxEntry,
  type InitiativeDriftReport,
  type InitiativeSummary,
  listDriftedArtifactsInPhaseOrder,
  mergePlaybooks,
  normalizeEnabledPhases,
  pageArtifactId,
  type PageDocument,
  type PhaseId,
  type PlanStep,
  type PlanStepStatus,
  type Playbook,
  propagateDecisionStaleness,
  type Question,
  recordArtifactBaseline,
  resolveDocumentTemplate,
  resolvePlaybook,
  type Signal,
  type SignalItem,
  type SignalMode,
  type SignalTarget,
  type WorkspaceConfig,
} from "../model/index.ts";
import { BUILTIN_PLAYBOOKS, DEFAULT_PLAYBOOK_ID } from "../playbooks/index.ts";
import type { EventBus } from "./ports/event-bus.ts";
import type {
  WorkspaceRepository,
  WorkspaceSnapshot,
} from "./ports/workspace-repository.ts";

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export class AtelierService {
  readonly #repo: WorkspaceRepository;
  readonly #events: EventBus;

  constructor(repo: WorkspaceRepository, events: EventBus) {
    this.#repo = repo;
    this.#events = events;
  }

  async init(
    title?: string,
    goal?: string,
    playbookId?: string,
  ): Promise<WorkspaceConfig> {
    return this.#repo.ensureInitialized(title, goal, playbookId);
  }

  async listInitiatives(): Promise<readonly InitiativeSummary[]> {
    await this.#repo.ensureInitialized();
    return this.#repo.listInitiatives();
  }

  async createInitiative(input: {
    readonly title: string;
    readonly goal?: string;
    readonly playbookId?: string;
  }): Promise<WorkspaceConfig> {
    const cfg = await this.#repo.createInitiative({
      title: input.title,
      goal:
        input.goal ??
        "Understand the problem, model the domain, and produce an executable plan.",
      playbookId: input.playbookId ?? DEFAULT_PLAYBOOK_ID,
    });
    this.#notify("initiative-created");
    return cfg;
  }

  async switchInitiative(id: string): Promise<WorkspaceConfig> {
    await this.#repo.setActiveInitiativeId(id);
    const cfg = await this.#repo.getConfig();
    this.#notify("initiative-switched");
    return cfg;
  }

  async deleteInitiative(id: string): Promise<void> {
    await this.#repo.deleteInitiative(id);
    this.#notify("initiative-deleted");
  }

  async listPlaybooks(): Promise<readonly Playbook[]> {
    await this.#repo.ensureInitialized();
    const [customPlaybooks, customTemplates] = await Promise.all([
      this.#repo.listCustomPlaybooks(),
      this.#repo.listCustomTemplates(),
    ]);
    return mergePlaybooks(BUILTIN_PLAYBOOKS, customPlaybooks, customTemplates);
  }

  async upsertPlaybook(input: Omit<Playbook, "source">): Promise<Playbook> {
    await this.#repo.ensureInitialized();
    const playbook: Playbook = { ...input, source: "custom" };
    await this.#repo.saveCustomPlaybook(playbook);
    this.#notify("playbook-updated");
    return playbook;
  }

  async deletePlaybook(id: string): Promise<void> {
    await this.#repo.ensureInitialized();
    await this.#repo.deleteCustomPlaybook(id);
    this.#notify("playbook-deleted");
  }

  async deletePage(slug: string): Promise<void> {
    await this.#repo.ensureInitialized();
    await this.#repo.deletePage(slug);
    this.#notify("page-deleted");
  }

  async getSnapshot(): Promise<WorkspaceSnapshot> {
    await this.#repo.ensureInitialized();
    return this.#repo.getSnapshot();
  }

  async updateConfig(patch: {
    title?: string;
    goal?: string;
    enabledPhases?: readonly PhaseId[];
  }): Promise<WorkspaceConfig> {
    const current = await this.#repo.ensureInitialized();
    const next: WorkspaceConfig = {
      ...current,
      title: patch.title ?? current.title,
      goal: patch.goal ?? current.goal,
      enabledPhases: patch.enabledPhases
        ? normalizeEnabledPhases(patch.enabledPhases)
        : current.enabledPhases,
      updatedAt: nowIso(),
    };
    await this.#repo.saveConfig(next);
    this.#notify("config-updated");
    return next;
  }

  async upsertPage(input: {
    slug: string;
    phase: PhaseId;
    docType?: DocumentType;
    status?: DocumentStatus;
    order?: number;
    parentSlug?: string | null;
    dependsOn?: readonly string[];
    title: string;
    summary: string;
    guidance?: string;
    body: string;
  }): Promise<PageDocument> {
    await this.#repo.ensureInitialized();
    const existing = (await this.#repo.listPages()).find((p) => p.slug === input.slug);
    const resolvedParent =
      input.parentSlug === null
        ? undefined
        : (input.parentSlug ?? existing?.parentSlug);
    const resolvedDependsOn =
      input.dependsOn !== undefined ? input.dependsOn : existing?.dependsOn;
    const page: PageDocument = {
      slug: input.slug,
      phase: input.phase,
      docType: input.docType ?? existing?.docType ?? "note",
      status: input.status ?? (existing?.status === "seed" ? "draft" : existing?.status ?? "draft"),
      order: input.order ?? existing?.order ?? 100,
      ...(resolvedParent ? { parentSlug: resolvedParent } : {}),
      ...(resolvedDependsOn && resolvedDependsOn.length > 0
        ? { dependsOn: [...resolvedDependsOn] }
        : {}),
      title: input.title,
      summary: input.summary,
      ...(input.guidance !== undefined
        ? { guidance: input.guidance }
        : existing?.guidance
          ? { guidance: existing.guidance }
          : {}),
      body: input.body,
      updatedAt: nowIso(),
    };
    await this.#repo.savePage(page);
    await this.#recordBaseline([pageArtifactId(page.slug)]);
    await this.#appendInbox(`Updated document "${page.title}"`, page.phase, page.slug);
    this.#notify("page-updated");
    return page;
  }

  async listTemplates(): Promise<readonly DocumentTemplate[]> {
    const config = await this.#repo.ensureInitialized();
    const playbooks = await this.listPlaybooks();
    return resolvePlaybook(config.playbookId, playbooks).templates;
  }

  async upsertTemplate(
    input: Omit<DocumentTemplate, "source">,
  ): Promise<DocumentTemplate> {
    await this.#repo.ensureInitialized();
    const template: DocumentTemplate = { ...input, source: "custom" };
    await this.#repo.saveCustomTemplate(template);
    await this.#appendInbox(
      `Saved document template "${template.label}" (${template.id})`,
      template.defaultPhase,
      template.id,
    );
    this.#notify("template-updated");
    return template;
  }

  async deleteTemplate(id: string): Promise<void> {
    await this.#repo.ensureInitialized();
    await this.#repo.deleteCustomTemplate(id);
    this.#notify("template-deleted");
  }

  async createPageFromTemplate(input: {
    templateId: DocumentType;
    phase?: PhaseId;
    title?: string;
    slug?: string;
  }): Promise<PageDocument> {
    await this.#repo.ensureInitialized();
    const templates = await this.listTemplates();
    const tpl = resolveDocumentTemplate(input.templateId, templates);
    const phase = input.phase ?? tpl.defaultPhase;
    const title = (input.title ?? tpl.defaultTitle).trim() || tpl.defaultTitle;
    const baseSlug =
      input.slug ??
      `${phase}-${title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 48)}-${Date.now().toString(36).slice(-4)}`;
    return this.upsertPage({
      slug: baseSlug,
      phase,
      docType: tpl.id,
      status: "draft",
      order: tpl.defaultOrder,
      ...(tpl.defaultParentSlug ? { parentSlug: tpl.defaultParentSlug } : {}),
      title,
      summary: tpl.defaultSummary,
      ...(tpl.guidance ? { guidance: tpl.guidance } : {}),
      body: tpl.initialBody,
    });
  }

  async scaffoldMissingTemplates(phase?: PhaseId): Promise<readonly PageDocument[]> {
    await this.#repo.ensureInitialized();
    const [existing, templates] = await Promise.all([
      this.#repo.listPages(),
      this.listTemplates(),
    ]);
    const existingTypes = new Set(existing.map((p) => `${p.phase}:${p.docType}`));
    const existingSlugs = new Set(existing.map((p) => p.slug));
    const created: PageDocument[] = [];
    const now = nowIso();

    for (const tpl of templates) {
      if (!tpl.autoScaffold) continue;
      if (phase && tpl.defaultPhase !== phase) continue;
      if (
        existingSlugs.has(tpl.defaultSlug) ||
        existingTypes.has(`${tpl.defaultPhase}:${tpl.id}`)
      ) {
        continue;
      }
      const page: PageDocument = {
        slug: tpl.defaultSlug,
        phase: tpl.defaultPhase,
        docType: tpl.id,
        status: "seed",
        order: tpl.defaultOrder,
        title: tpl.defaultTitle,
        summary: tpl.defaultSummary,
        ...(tpl.guidance ? { guidance: tpl.guidance } : {}),
        body: tpl.initialBody,
        updatedAt: now,
      };
      await this.#repo.savePage(page);
      created.push(page);
    }

    if (created.length > 0) {
      this.#notify("templates-scaffolded");
    }
    return created;
  }

  async addSource(input: {
    title: string;
    kind: DiscoverySource["kind"];
    content: string;
    url?: string;
    attachments?: DiscoverySource["attachments"];
  }): Promise<DiscoverySource> {
    await this.#repo.ensureInitialized();
    const sources = await this.#repo.listSources();
    const item: DiscoverySource = {
      id: makeId("src"),
      title: input.title,
      kind: input.kind,
      content: input.content,
      ...(input.url ? { url: input.url } : {}),
      ...(input.attachments && input.attachments.length > 0
        ? { attachments: input.attachments }
        : {}),
      addedAt: nowIso(),
    };
    await this.#repo.saveSources([...sources, item]);
    await this.#recordBaseline(["sources"]);
    await this.#appendInbox(`Added discovery source "${item.title}"`, "discover", item.id);
    this.#notify("source-added");
    return item;
  }

  async upsertDecision(input: {
    id?: string;
    title: string;
    verdict: string;
    rationale: string;
    reversalCost: "cheap" | "hard";
    status?: "proposed" | "accepted" | "stale";
    dependsOn?: readonly string[];
    linkedPhases?: readonly PhaseId[];
  }): Promise<Decision> {
    await this.#repo.ensureInitialized();
    const now = nowIso();
    const existing = await this.#repo.listDecisions();
    const id = input.id ?? makeId("dec");
    const isEdit = existing.some((d) => d.id === id);

    const decision: Decision = {
      id,
      title: input.title,
      verdict: input.verdict,
      rationale: input.rationale,
      reversalCost: input.reversalCost,
      status: input.status ?? "accepted",
      dependsOn: input.dependsOn ?? [],
      linkedPhases: input.linkedPhases ?? ["discuss"],
      updatedAt: now,
    };

    let next: readonly Decision[] = isEdit
      ? existing.map((d) => (d.id === id ? decision : d))
      : [...existing, decision];

    if (isEdit) {
      next = propagateDecisionStaleness(next, id, now);
    }

    await this.#repo.saveDecisions(next);
    await this.#recordBaseline([decisionArtifactId(decision.id)]);
    await this.#appendInbox(
      `${isEdit ? "Updated" : "Recorded"} decision "${decision.title}"`,
      "discuss",
      decision.id,
    );
    this.#notify("decision-upserted");
    return decision;
  }

  async upsertGlossaryTerm(input: {
    id?: string;
    area: string;
    term: string;
    definition: string;
    aliases?: readonly string[];
    invariants?: readonly string[];
  }): Promise<GlossaryTerm> {
    await this.#repo.ensureInitialized();
    const existing = await this.#repo.listGlossary();
    const id = input.id ?? makeId("term");
    const term: GlossaryTerm = {
      id,
      area: input.area || "core",
      term: input.term,
      definition: input.definition,
      aliases: input.aliases ?? [],
      invariants: input.invariants ?? [],
      updatedAt: nowIso(),
    };
    const exists = existing.some((t) => t.id === id);
    const next = exists
      ? existing.map((t) => (t.id === id ? term : t))
      : [...existing, term];
    await this.#repo.saveGlossary(next);
    await this.#recordBaseline(["glossary"]);
    await this.#appendInbox(`Updated glossary term "${term.term}" (${term.area})`, "model", term.id);
    this.#notify("glossary-updated");
    return term;
  }

  async upsertDiagram(input: Omit<Diagram, "updatedAt">): Promise<Diagram> {
    await this.#repo.ensureInitialized();
    const existing = await this.#repo.listDiagrams();
    const diagram: Diagram = { ...input, updatedAt: nowIso() };
    const exists = existing.some((d) => d.id === diagram.id);
    const next = exists
      ? existing.map((d) => (d.id === diagram.id ? diagram : d))
      : [...existing, diagram];
    await this.#repo.saveDiagrams(next);
    await this.#recordBaseline([diagramArtifactId(diagram.id)]);
    await this.#appendInbox(`Updated diagram "${diagram.title}"`, diagram.phase, diagram.id);
    this.#notify("diagram-updated");
    return diagram;
  }

  async upsertQuestion(input: {
    id?: string;
    phase: PhaseId;
    title: string;
    prompt: string;
    kind: Question["kind"];
    reversalCost: "cheap" | "hard";
    options?: Question["options"];
  }): Promise<Question> {
    await this.#repo.ensureInitialized();
    const existing = await this.#repo.listQuestions();
    const id = input.id ?? makeId("q");
    const question: Question = {
      id,
      phase: input.phase,
      title: input.title,
      prompt: input.prompt ?? "",
      kind: input.kind ?? "single-choice",
      reversalCost: input.reversalCost ?? "cheap",
      options: input.options ?? [],
      status: "open",
      createdAt: nowIso(),
    };
    const exists = existing.some((q) => q.id === id);
    const next = exists
      ? existing.map((q) => (q.id === id ? question : q))
      : [...existing, question];
    await this.#repo.saveQuestions(next);
    await this.#appendInbox(`New question: "${question.title}"`, question.phase, question.id);
    this.#notify("question-upserted");
    return question;
  }

  async answerQuestion(
    id: string,
    selectedOptionIds: readonly string[],
    freeText: string,
    emitSignal = true,
  ): Promise<Question> {
    await this.#repo.ensureInitialized();
    const existing = await this.#repo.listQuestions();
    const found = existing.find((q) => q.id === id);
    if (!found) {
      throw new Error(`Question not found: ${id}`);
    }
    const updated: Question = {
      ...found,
      status: "answered",
      answer: {
        selectedOptionIds,
        freeText,
        answeredAt: nowIso(),
      },
    };
    await this.#repo.saveQuestions(existing.map((q) => (q.id === id ? updated : q)));
    if (emitSignal) {
      await this.emitSignal({
        mode: "single",
        signalTarget: "workspace",
        items: [
          {
            action: "answer-question",
            phase: found.phase,
            target: { kind: "question", id: found.id, label: found.title },
            message: freeText || `Selected: ${selectedOptionIds.join(", ")}`,
            metadata: { selectedOptionIds, freeText },
          },
        ],
      });
    } else {
      this.#notify("question-answered");
    }
    return updated;
  }

  async addComment(input: {
    phase: PhaseId;
    target: CommentTarget;
    author: "human" | "agent";
    body: string;
    status?: Comment["status"];
    context?: Comment["context"];
  }): Promise<Comment> {
    await this.#repo.ensureInitialized();
    const existing = await this.#repo.listComments();
    const now = nowIso();
    const comment: Comment = {
      id: makeId("cmt"),
      phase: input.phase,
      target: input.target,
      author: input.author,
      body: input.body,
      status: input.status ?? "queued",
      context: input.context ?? {
        phase: input.phase,
        selfDev: input.target.kind === "ui-element",
        ...(input.target.textSelection?.quote
          ? { targetExcerpt: input.target.textSelection.quote }
          : input.target.region?.textExcerpt
            ? { targetExcerpt: input.target.region.textExcerpt }
            : {}),
      },
      createdAt: now,
      updatedAt: now,
    };
    await this.#repo.saveComments([...existing, comment]);
    this.#notify("comment-added");
    return comment;
  }

  async updateComment(
    id: string,
    patch: {
      body?: string;
      status?: Comment["status"];
      resolutionNote?: string;
    },
  ): Promise<Comment> {
    await this.#repo.ensureInitialized();
    const comments = await this.#repo.listComments();
    const found = comments.find((c) => c.id === id);
    if (!found) {
      throw new Error(`Comment not found: ${id}`);
    }
    const now = nowIso();
    const nextStatus = patch.status ?? found.status;
    const updated: Comment = {
      ...found,
      body: patch.body !== undefined ? patch.body : found.body,
      status: nextStatus,
      updatedAt: now,
      ...(patch.resolutionNote !== undefined
        ? { resolutionNote: patch.resolutionNote }
        : {}),
      ...(nextStatus === "resolved" && !found.resolvedAt
        ? { resolvedAt: now }
        : {}),
    };
    await this.#repo.saveComments(comments.map((c) => (c.id === id ? updated : c)));
    this.#notify("comment-updated");
    return updated;
  }

  async deleteComment(id: string): Promise<void> {
    await this.#repo.ensureInitialized();
    const comments = await this.#repo.listComments();
    const next = comments.filter((c) => c.id !== id);
    await this.#repo.saveComments(next);
    this.#notify("comment-deleted");
  }

  async linkCommentToSignal(commentId: string, signalId: string): Promise<void> {
    const comments = await this.#repo.listComments();
    const next = comments.map((c) =>
      c.id === commentId ? { ...c, signalId, updatedAt: nowIso() } : c,
    );
    await this.#repo.saveComments(next);
  }

  async flushQueuedComments(signalTarget: SignalTarget = "workspace"): Promise<Signal | null> {
    await this.#repo.ensureInitialized();
    const comments = await this.#repo.listComments();
    const isSelfDevComment = (c: Comment) =>
      c.target.kind === "ui-element" || c.context?.selfDev === true;

    const matchesTarget = (c: Comment) =>
      c.status === "queued" &&
      c.author === "human" &&
      (signalTarget === "self-dev" ? isSelfDevComment(c) : !isSelfDevComment(c));

    const queued = comments.filter(matchesTarget);
    if (queued.length === 0) return null;

    const signal = await this.emitSignal({
      mode: queued.length === 1 ? "single" : "batch",
      signalTarget,
      items: queued.map((c) => ({
        action:
          signalTarget === "self-dev"
            ? "self-dev-edit"
            : queued.length === 1
              ? "comment"
              : "batch-comments",
        phase: c.phase,
        target: c.target,
        message: c.body,
        metadata: {
          commentId: c.id,
          commentStatus: "sent",
          ...(c.context ? { context: c.context } : {}),
        },
      })),
    });

    const queuedIds = new Set(queued.map((c) => c.id));
    const now = nowIso();
    const updated = comments.map((c) =>
      queuedIds.has(c.id)
        ? { ...c, status: "sent" as const, signalId: signal.id, updatedAt: now }
        : c,
    );
    await this.#repo.saveComments(updated);
    this.#notify("comments-flushed");
    return signal;
  }

  async emitSignal(input: {
    mode: SignalMode;
    signalTarget: SignalTarget;
    items: readonly SignalItem[];
  }): Promise<Signal> {
    await this.#repo.ensureInitialized();
    const signals = await this.#repo.listSignals();
    const signal: Signal = {
      id: makeId("sig"),
      mode: input.mode,
      signalTarget: input.signalTarget,
      items: input.items,
      status: "pending",
      createdAt: nowIso(),
    };
    await this.#repo.saveSignals([...signals, signal]);
    this.#events.publish({ type: "signal-emitted", signal });
    this.#notify("signal-emitted");
    return signal;
  }

  async listPendingSignals(target?: SignalTarget): Promise<readonly Signal[]> {
    await this.#repo.ensureInitialized();
    const signals = await this.#repo.listSignals();
    return signals.filter(
      (s) => s.status === "pending" && (!target || s.signalTarget === target),
    );
  }

  async acknowledgeSignal(id: string): Promise<Signal> {
    await this.#repo.ensureInitialized();
    const signals = await this.#repo.listSignals();
    const found = signals.find((s) => s.id === id);
    if (!found) {
      throw new Error(`Signal not found: ${id}`);
    }
    if (found.status !== "pending") return found;
    const acknowledged: Signal = {
      ...found,
      status: "acknowledged",
      acknowledgedAt: nowIso(),
    };
    await this.#repo.saveSignals(signals.map((s) => (s.id === id ? acknowledged : s)));
    this.#notify("signal-acknowledged");
    return acknowledged;
  }

  async cancelSignal(id: string, reason = "Cancelled by user"): Promise<Signal> {
    return this.completeSignal(id, reason);
  }

  async completeSignal(id: string, agentSummary: string): Promise<Signal> {
    await this.#repo.ensureInitialized();
    const signals = await this.#repo.listSignals();
    const found = signals.find((s) => s.id === id);
    if (!found) {
      throw new Error(`Signal not found: ${id}`);
    }
    const now = nowIso();
    const completed: Signal = {
      ...found,
      status: "completed",
      completedAt: now,
      agentSummary,
    };
    await this.#repo.saveSignals(signals.map((s) => (s.id === id ? completed : s)));

    // Auto-resolve every comment associated with this signal so agents always see accurate state.
    const referencedCommentIds = new Set<string>();
    for (const item of found.items) {
      const cid = item.metadata?.commentId;
      if (typeof cid === "string") referencedCommentIds.add(cid);
    }
    const comments = await this.#repo.listComments();
    let commentsChanged = false;
    const updatedComments = comments.map((c) => {
      if (referencedCommentIds.has(c.id) || c.signalId === id) {
        commentsChanged = true;
        return {
          ...c,
          status: "resolved" as const,
          resolutionNote: agentSummary,
          resolvedAt: now,
          updatedAt: now,
        };
      }
      return c;
    });
    if (commentsChanged) {
      await this.#repo.saveComments(updatedComments);
    }

    await this.#appendInbox(agentSummary, found.items[0]?.phase ?? "discover", id);
    this.#notify("signal-completed");
    return completed;
  }

  async markInboxRead(id?: string): Promise<void> {
    await this.#repo.ensureInitialized();
    const entries = await this.#repo.listInbox();
    const next = entries.map((e) =>
      !id || e.id === id ? { ...e, read: true } : e,
    );
    await this.#repo.saveInbox(next);
    this.#notify("inbox-updated");
  }

  async savePlan(plan: Omit<ExecutablePlan, "updatedAt">): Promise<ExecutablePlan> {
    await this.#repo.ensureInitialized();
    const existing = await this.#repo.getPlan();
    const existingById = new Map((existing?.steps ?? []).map((s) => [s.id, s]));
    const mergedSteps: PlanStep[] = plan.steps.map((step) => {
      if (step.status !== undefined) {
        return {
          ...step,
          ...(step.status === "done" && !step.completedAt ? { completedAt: nowIso() } : {}),
        };
      }
      const prev = existingById.get(step.id);
      if (prev && prev.title === step.title && prev.description === step.description) {
        return {
          ...step,
          status: prev.status ?? "pending",
          ...(prev.completedAt ? { completedAt: prev.completedAt } : {}),
          ...(prev.note ? { note: prev.note } : {}),
        };
      }
      return { ...step, status: "pending" };
    });

    const saved: ExecutablePlan = {
      ...plan,
      steps: mergedSteps,
      updatedAt: nowIso(),
    };
    await this.#repo.savePlan(saved);
    await this.#recordBaseline(["plan"]);
    await this.#appendInbox(`Updated executable plan "${saved.title}"`, "plan", "plan");
    this.#notify("plan-updated");
    return saved;
  }

  async updatePlanStepStatus(
    stepId: string,
    status: PlanStepStatus,
    note?: string,
  ): Promise<ExecutablePlan> {
    await this.#repo.ensureInitialized();
    const existing = await this.#repo.getPlan();
    if (!existing) throw new Error("No executable plan saved yet");
    let found = false;
    const now = nowIso();
    const steps: PlanStep[] = existing.steps.map((step) => {
      if (step.id !== stepId) return step;
      found = true;
      const nextNote = note !== undefined ? note : step.note;
      return {
        id: step.id,
        title: step.title,
        description: step.description,
        status,
        ...(status === "done" ? { completedAt: now } : {}),
        ...(nextNote ? { note: nextNote } : {}),
      };
    });
    if (!found) throw new Error(`Plan step not found: ${stepId}`);
    const saved: ExecutablePlan = { ...existing, steps, updatedAt: now };
    await this.#repo.savePlan(saved);
    this.#notify("plan-step-updated");
    return saved;
  }

  async emitExecutePlanSignal(stepIds?: readonly string[]): Promise<Signal | null> {
    await this.#repo.ensureInitialized();
    const plan = await this.#repo.getPlan();
    if (!plan) throw new Error("No executable plan saved yet");
    const targetSteps =
      stepIds && stepIds.length > 0
        ? plan.steps.filter((s) => stepIds.includes(s.id))
        : plan.steps.filter((s) => (s.status ?? "pending") !== "done");
    if (targetSteps.length === 0) return null;

    const lines = targetSteps.map(
      (s) => `- [${s.id}] ${s.title}: ${s.description}`,
    );
    const checks = plan.checks
      .map((c) => `- ${c.description}${c.command ? ` (\`${c.command}\`)` : ""}`)
      .join("\n");

    return this.emitSignal({
      mode: targetSteps.length > 1 ? "batch" : "single",
      signalTarget: "workspace",
      items: [
        {
          action: "execute-plan",
          phase: "plan",
          target: {
            kind: "plan-step",
            id: targetSteps.length === 1 ? targetSteps[0]!.id : "plan-todos",
            label:
              targetSteps.length === 1
                ? targetSteps[0]!.title
                : `${targetSteps.length} remaining plan steps`,
          },
          message:
            `Execute the following pending plan step(s) in the codebase:\n${lines.join("\n")}\n\n` +
            `Verification checks to pass:\n${checks}\n\n` +
            `As each step completes, mark it done via \`bun run src/cli.ts complete-step <step-id> --status done\` and update the build report via \`atelier submit-report\`.`,
          metadata: {
            planTitle: plan.title,
            stepIds: targetSteps.map((s) => s.id),
          },
        },
      ],
    });
  }

  async saveReport(report: Omit<BuildReport, "updatedAt">): Promise<BuildReport> {
    await this.#repo.ensureInitialized();
    const saved: BuildReport = { ...report, updatedAt: nowIso() };
    await this.#repo.saveReport(saved);
    await this.#recordBaseline(["report"]);
    await this.#appendInbox(`Submitted build report (${saved.status})`, "report", "report");
    this.#notify("report-updated");
    return saved;
  }

  async getImpactReport(): Promise<EvaluatedImpactReport> {
    const snap = await this.#repo.getSnapshot();
    return snap.impactReport;
  }

  async saveImpactReport(input: {
    readonly summary: string;
    readonly overallVerdict?: ImpactVerdict | null;
    readonly recordedMeasures: readonly RecordedImpactMeasure[];
  }): Promise<EvaluatedImpactReport> {
    await this.#repo.ensureInitialized();
    const doc: ImpactReportDocument = {
      summary: input.summary,
      ...(input.overallVerdict ? { overallVerdict: input.overallVerdict } : {}),
      recordedMeasures: [...input.recordedMeasures],
      updatedAt: nowIso(),
    };
    await this.#repo.saveImpactReport(doc);
    await this.#appendInbox("Updated Atelier Impact report", "report", "impact-report");
    this.#notify("impact-report-updated");
    const snap = await this.#repo.getSnapshot();
    return snap.impactReport;
  }

  async getDriftReport(): Promise<InitiativeDriftReport> {
    await this.#repo.ensureInitialized();
    const [pages, sources, decisions, glossary, diagrams, plan, report, baseline] =
      await Promise.all([
        this.#repo.listPages(),
        this.#repo.listSources(),
        this.#repo.listDecisions(),
        this.#repo.listGlossary(),
        this.#repo.listDiagrams(),
        this.#repo.getPlan(),
        this.#repo.getReport(),
        this.#repo.getDependencyBaseline(),
      ]);
    return evaluateDependencyDrift(
      { pages, sources, decisions, glossary, diagrams, plan, report },
      baseline,
    );
  }

  /**
   * Marks specific artifacts (or all drifted artifacts when omitted) as freshly reconciled
   * against their current upstream content hashes.
   */
  async markArtifactsReconciled(artifactIds?: readonly ArtifactId[]): Promise<InitiativeDriftReport> {
    await this.#repo.ensureInitialized();
    const [pages, sources, decisions, glossary, diagrams, plan, report, previous] =
      await Promise.all([
        this.#repo.listPages(),
        this.#repo.listSources(),
        this.#repo.listDecisions(),
        this.#repo.listGlossary(),
        this.#repo.listDiagrams(),
        this.#repo.getPlan(),
        this.#repo.getReport(),
        this.#repo.getDependencyBaseline(),
      ]);
    const baseInput = { pages, sources, decisions, glossary, diagrams, plan, report };
    const idsToReconcile =
      artifactIds && artifactIds.length > 0
        ? artifactIds
        : evaluateDependencyDrift(baseInput, previous).nodes.map((n) => n.id);
    const idSet = new Set(idsToReconcile);
    const now = nowIso();

    const updatedPages: PageDocument[] = [];
    for (const p of pages) {
      if (p.status === "stale" && idSet.has(pageArtifactId(p.slug))) {
        const cleared: PageDocument = { ...p, status: "draft", updatedAt: now };
        await this.#repo.savePage(cleared);
        updatedPages.push(cleared);
      } else {
        updatedPages.push(p);
      }
    }

    const evalInput = { pages: updatedPages, sources, decisions, glossary, diagrams, plan, report };
    const nextBaseline = recordArtifactBaseline(evalInput, previous, idsToReconcile, now);
    await this.#repo.saveDependencyBaseline(nextBaseline);
    this.#notify("dependencies-reconciled");
    return evaluateDependencyDrift(evalInput, nextBaseline);
  }

  /**
   * Emits a deterministic `update-downstream` signal enumerating every drifted artifact
   * in topological phase order along with the exact upstream changes that caused drift.
   */
  async emitReconcileSignal(targetArtifactIds?: readonly ArtifactId[]): Promise<Signal | null> {
    const report = await this.getDriftReport();
    const filterSet =
      targetArtifactIds && targetArtifactIds.length > 0 ? new Set(targetArtifactIds) : null;
    const drifted = listDriftedArtifactsInPhaseOrder(report).filter(
      (n) => !filterSet || filterSet.has(n.id),
    );
    if (drifted.length === 0) return null;

    const summaryLines = drifted.map((node) => {
      const upList = node.staleReasons
        .map((r) => `${r.upstreamLabel} (${r.upstreamId}: ${r.reason})`)
        .join("; ");
      return `- [${node.phase}] ${node.label} (${node.id}) <- changed upstreams: ${upList}`;
    });

    return this.emitSignal({
      mode: drifted.length > 1 ? "batch" : "single",
      signalTarget: "workspace",
      items: [
        {
          action: "update-downstream",
          phase: drifted[0]!.phase,
          target: {
            kind: "page",
            id: drifted.length === 1 ? drifted[0]!.id : "initiative-drift",
            label:
              drifted.length === 1
                ? drifted[0]!.label
                : `${drifted.length} drifted artifacts across initiative`,
          },
          message: `Reconcile drifted downstream artifacts in phase order so the initiative stays consistent:\n${summaryLines.join("\n")}\n\nAfter updating each artifact (or verifying no content change is needed), run \`atelier reconcile\` for any verified unchanged artifacts.`,
          metadata: {
            driftedArtifactIds: drifted.map((n) => n.id),
            staleReasonsByArtifact: Object.fromEntries(
              drifted.map((n) => [n.id, n.staleReasons]),
            ),
          },
        },
      ],
    });
  }

  async #recordBaseline(reconciledIds: readonly ArtifactId[]): Promise<void> {
    const [pages, sources, decisions, glossary, diagrams, plan, report, previous] =
      await Promise.all([
        this.#repo.listPages(),
        this.#repo.listSources(),
        this.#repo.listDecisions(),
        this.#repo.listGlossary(),
        this.#repo.listDiagrams(),
        this.#repo.getPlan(),
        this.#repo.getReport(),
        this.#repo.getDependencyBaseline(),
      ]);
    const nextBaseline = recordArtifactBaseline(
      { pages, sources, decisions, glossary, diagrams, plan, report },
      previous,
      reconciledIds,
      nowIso(),
    );
    await this.#repo.saveDependencyBaseline(nextBaseline);
  }

  async #appendInbox(summary: string, phase: PhaseId, targetId?: string): Promise<void> {
    const entries = await this.#repo.listInbox();
    const entry: InboxEntry = {
      id: makeId("inb"),
      summary,
      phase,
      ...(targetId ? { targetId } : {}),
      read: false,
      createdAt: nowIso(),
    };
    await this.#repo.saveInbox([entry, ...entries].slice(0, 100));
  }

  #notify(reason: string): void {
    this.#events.publish({ type: "workspace-updated", at: nowIso(), reason });
  }
}
