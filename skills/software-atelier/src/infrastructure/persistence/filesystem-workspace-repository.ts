import { mkdir, readdir, rename, rm, unlink } from "node:fs/promises";
import { join } from "node:path";
import YAML from "yaml";
import type {
  WorkspaceRepository,
  WorkspaceSnapshot,
} from "../../application/ports/workspace-repository.ts";
import {
  BUILTIN_PLAYBOOKS,
  DEFAULT_DOCUMENT_TEMPLATES,
  DEFAULT_HYPERAGENTIC_PLAYBOOK,
  DEFAULT_PLAYBOOK_ID,
} from "../../playbooks/index.ts";
import {
  type BuildReport,
  type Comment,
  DEFAULT_ENABLED_PHASES,
  type Decision,
  type DependencyBaseline,
  type Diagram,
  emptyDependencyBaseline,
  evaluateDependencyDrift,
  evaluateImpactReport,
  type DiscoverySource,
  type DocumentStatus,
  type DocumentTemplate,
  type DocumentType,
  type ExecutablePlan,
  type ImpactReportDocument,
  type GlossaryTerm,
  type InboxEntry,
  type InitiativeSummary,
  mergeDocumentTemplates,
  mergePlaybooks,
  type PageDocument,
  type PhaseId,
  type Playbook,
  type Question,
  resolvePlaybook,
  type Signal,
  type WorkspaceConfig,
} from "../../model/index.ts";

function formatMarkdownPage(page: PageDocument): string {
  const frontmatter = YAML.stringify({
    slug: page.slug,
    type: page.docType,
    phase: page.phase,
    status: page.status,
    order: page.order,
    ...(page.parentSlug ? { parentSlug: page.parentSlug } : {}),
    ...(page.dependsOn && page.dependsOn.length > 0 ? { dependsOn: [...page.dependsOn] } : {}),
    title: page.title,
    summary: page.summary,
    ...(page.guidance ? { guidance: page.guidance } : {}),
    updatedAt: page.updatedAt,
  }).trimEnd();
  return `---\n${frontmatter}\n---\n\n${page.body.trimEnd()}\n`;
}

function parseMarkdownPage(raw: string, fallbackSlug: string): PageDocument {
  const match = raw.match(/^---\n([\s\S]*?)\n---\n*([\s\S]*)$/);
  if (!match) {
    return {
      slug: fallbackSlug,
      phase: "discover",
      docType: "note",
      status: "draft",
      order: 100,
      title: fallbackSlug,
      summary: "",
      body: raw.trim(),
      updatedAt: new Date().toISOString(),
    };
  }
  const meta = YAML.parse(match[1] ?? "") as Partial<PageDocument> & {
    type?: DocumentType;
  };
  return {
    slug: meta.slug ?? fallbackSlug,
    phase: (meta.phase as PhaseId | undefined) ?? "discover",
    docType: meta.type ?? meta.docType ?? "note",
    status: (meta.status as DocumentStatus | undefined) ?? "draft",
    order: typeof meta.order === "number" ? meta.order : 100,
    ...(meta.parentSlug ? { parentSlug: meta.parentSlug } : {}),
    ...(Array.isArray(meta.dependsOn) && meta.dependsOn.length > 0
      ? { dependsOn: meta.dependsOn.map(String) }
      : {}),
    title: meta.title ?? fallbackSlug,
    summary: meta.summary ?? "",
    ...(meta.guidance ? { guidance: meta.guidance } : {}),
    body: (match[2] ?? "").trim(),
    updatedAt: meta.updatedAt ?? new Date().toISOString(),
  };
}

interface WorkspaceIndexFile {
  readonly activeInitiativeId: string;
}

const LEGACY_ENTRIES = [
  "workspace.json",
  "pages",
  "sources.json",
  "decisions.json",
  "glossary.json",
  "diagrams.json",
  "questions.json",
  "comments.json",
  "inbox.json",
  "plan.json",
  "report.json",
] as const;

function makeSampleDiagram(now: string): Diagram {
  return {
    id: "diag-context",
    phase: "model",
    title: "System Context (Sample)",
    description: "Click any region, node, or edge to attach a targeted comment.",
    kind: "svg-declarative",
    svgSpec: {
      viewBox: { width: 760, height: 320 },
      regions: [
        {
          id: "reg-core",
          label: "Domain Core",
          x: 240,
          y: 30,
          width: 280,
          height: 240,
          tone: "accent",
        },
      ],
      nodes: [
        {
          id: "node-actor",
          label: "Human / Client",
          subtitle: "Inputs & review",
          x: 30,
          y: 110,
          width: 150,
          height: 72,
          tone: "neutral",
        },
        {
          id: "node-usecase",
          label: "Application Use Cases",
          subtitle: "Ports & orchestration",
          x: 280,
          y: 75,
          width: 200,
          height: 64,
          tone: "accent",
        },
        {
          id: "node-domain",
          label: "Domain Model",
          subtitle: "Entities & invariants",
          x: 280,
          y: 175,
          width: 200,
          height: 64,
          tone: "success",
        },
        {
          id: "node-adapter",
          label: "Infrastructure Adapters",
          subtitle: "Persistence & APIs",
          x: 575,
          y: 110,
          width: 160,
          height: 72,
          tone: "warning",
        },
      ],
      edges: [
        { id: "edge-1", from: "node-actor", to: "node-usecase", label: "signals" },
        { id: "edge-2", from: "node-usecase", to: "node-domain", label: "enforces" },
        {
          id: "edge-3",
          from: "node-adapter",
          to: "node-usecase",
          label: "implements ports",
          dashed: true,
        },
      ],
    },
    updatedAt: now,
  };
}

export class FilesystemWorkspaceRepository implements WorkspaceRepository {
  readonly #rootDir: string;

  constructor(rootDir: string) {
    this.#rootDir = rootDir;
  }

  get rootDir(): string {
    return this.#rootDir;
  }

  #initiativesRoot(): string {
    return join(this.#rootDir, "initiatives");
  }

  #initiativeDir(id: string): string {
    const safeId = id.replace(/[^a-zA-Z0-9._-]/g, "-");
    return join(this.#initiativesRoot(), safeId);
  }

  async #migrateLegacyIfNeeded(): Promise<void> {
    const legacyConfigFile = Bun.file(join(this.#rootDir, "workspace.json"));
    const indexFile = Bun.file(join(this.#rootDir, "index.json"));
    if (!(await legacyConfigFile.exists()) || (await indexFile.exists())) {
      return;
    }

    const rawConfig = (await legacyConfigFile.json()) as Partial<WorkspaceConfig>;
    const initId = rawConfig.id ?? `init-${crypto.randomUUID().slice(0, 8)}`;
    const destDir = this.#initiativeDir(initId);
    await mkdir(destDir, { recursive: true });

    for (const entry of LEGACY_ENTRIES) {
      const src = join(this.#rootDir, entry);
      const dst = join(destDir, entry);
      try {
        await rename(src, dst);
      } catch {
        // Entry may not exist; skip cleanly.
      }
    }

    const migratedConfig: WorkspaceConfig = {
      id: initId,
      title: rawConfig.title ?? "Atelier Initiative",
      goal:
        rawConfig.goal ??
        "Understand the problem, model the domain, and produce an executable plan.",
      playbookId: rawConfig.playbookId ?? DEFAULT_PLAYBOOK_ID,
      enabledPhases: rawConfig.enabledPhases ?? [...DEFAULT_ENABLED_PHASES],
      createdAt: rawConfig.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await Bun.write(
      join(destDir, "workspace.json"),
      `${JSON.stringify(migratedConfig, null, 2)}\n`,
    );
    await Bun.write(
      join(this.#rootDir, "index.json"),
      `${JSON.stringify({ activeInitiativeId: initId } satisfies WorkspaceIndexFile, null, 2)}\n`,
    );
  }

  async #resolveActiveDir(): Promise<{ id: string; dir: string }> {
    await this.#migrateLegacyIfNeeded();
    const indexFile = Bun.file(join(this.#rootDir, "index.json"));
    if (await indexFile.exists()) {
      const idx = (await indexFile.json()) as Partial<WorkspaceIndexFile>;
      if (idx.activeInitiativeId) {
        const dir = this.#initiativeDir(idx.activeInitiativeId);
        if (await Bun.file(join(dir, "workspace.json")).exists()) {
          return { id: idx.activeInitiativeId, dir };
        }
      }
    }
    const existing = await this.listInitiatives();
    if (existing[0]) {
      await this.setActiveInitiativeId(existing[0].id);
      return { id: existing[0].id, dir: this.#initiativeDir(existing[0].id) };
    }
    const created = await this.createInitiative({
      title: "Atelier Workspace",
      goal: "Understand the problem, model the domain, and produce an executable plan.",
      playbookId: DEFAULT_PLAYBOOK_ID,
    });
    return { id: created.id, dir: this.#initiativeDir(created.id) };
  }

  async ensureInitialized(
    title?: string,
    goal?: string,
    playbookId?: string,
  ): Promise<WorkspaceConfig> {
    await mkdir(this.#rootDir, { recursive: true });
    await this.#migrateLegacyIfNeeded();
    const indexFile = Bun.file(join(this.#rootDir, "index.json"));
    if (await indexFile.exists()) {
      const { dir } = await this.#resolveActiveDir();
      const raw = (await Bun.file(join(dir, "workspace.json")).json()) as Partial<WorkspaceConfig>;
      return {
        id: raw.id ?? "init-default",
        title: raw.title ?? "Atelier Workspace",
        goal: raw.goal ?? "",
        playbookId: raw.playbookId ?? DEFAULT_PLAYBOOK_ID,
        enabledPhases: raw.enabledPhases ?? [...DEFAULT_ENABLED_PHASES],
        createdAt: raw.createdAt ?? new Date().toISOString(),
        updatedAt: raw.updatedAt ?? new Date().toISOString(),
      };
    }

    return this.createInitiative({
      title: title ?? "Atelier Workspace",
      goal:
        goal ??
        "Understand the problem, model the domain, and produce an executable plan.",
      playbookId: playbookId ?? DEFAULT_PLAYBOOK_ID,
    });
  }

  async listInitiatives(): Promise<readonly InitiativeSummary[]> {
    await this.#migrateLegacyIfNeeded();
    const root = this.#initiativesRoot();
    await mkdir(root, { recursive: true });
    const entries = await readdir(root, { withFileTypes: true });
    const items: InitiativeSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const cfgFile = Bun.file(join(root, entry.name, "workspace.json"));
      if (!(await cfgFile.exists())) continue;
      const cfg = (await cfgFile.json()) as Partial<WorkspaceConfig>;
      items.push({
        id: cfg.id ?? entry.name,
        title: cfg.title ?? entry.name,
        goal: cfg.goal ?? "",
        playbookId: cfg.playbookId ?? DEFAULT_PLAYBOOK_ID,
        createdAt: cfg.createdAt ?? new Date().toISOString(),
        updatedAt: cfg.updatedAt ?? new Date().toISOString(),
      });
    }
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async getActiveInitiativeId(): Promise<string> {
    const { id } = await this.#resolveActiveDir();
    return id;
  }

  async setActiveInitiativeId(id: string): Promise<void> {
    const dir = this.#initiativeDir(id);
    if (!(await Bun.file(join(dir, "workspace.json")).exists())) {
      throw new Error(`Initiative not found: ${id}`);
    }
    await mkdir(this.#rootDir, { recursive: true });
    await Bun.write(
      join(this.#rootDir, "index.json"),
      `${JSON.stringify({ activeInitiativeId: id } satisfies WorkspaceIndexFile, null, 2)}\n`,
    );
  }

  async createInitiative(input: {
    readonly title: string;
    readonly goal: string;
    readonly playbookId: string;
  }): Promise<WorkspaceConfig> {
    await mkdir(this.#initiativesRoot(), { recursive: true });
    const [customPlaybooks, customTemplates] = await Promise.all([
      this.listCustomPlaybooks(),
      this.listCustomTemplates(),
    ]);
    const playbooks = mergePlaybooks(BUILTIN_PLAYBOOKS, customPlaybooks, customTemplates);
    const playbook = resolvePlaybook(
      input.playbookId,
      playbooks,
      DEFAULT_HYPERAGENTIC_PLAYBOOK,
    );

    const slugPart = input.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 28);
    const id = `init-${slugPart || "work"}-${crypto.randomUUID().slice(0, 6)}`;
    const dir = this.#initiativeDir(id);
    await mkdir(join(dir, "pages"), { recursive: true });

    const now = new Date().toISOString();
    const enabledPhases = playbook.phases
      .filter((p) => p.defaultEnabled)
      .map((p) => p.id);
    const config: WorkspaceConfig = {
      id,
      title: input.title,
      goal: input.goal,
      playbookId: playbook.id,
      enabledPhases:
        enabledPhases.length > 0 ? enabledPhases : [...DEFAULT_ENABLED_PHASES],
      createdAt: now,
      updatedAt: now,
    };

    await Bun.write(
      join(dir, "workspace.json"),
      `${JSON.stringify(config, null, 2)}\n`,
    );
    await Bun.write(
      join(this.#rootDir, "index.json"),
      `${JSON.stringify({ activeInitiativeId: id } satisfies WorkspaceIndexFile, null, 2)}\n`,
    );

    // Scaffold auto-scaffold documents from the chosen Playbook
    for (const tpl of playbook.templates) {
      if (!tpl.autoScaffold) continue;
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
      const safeSlug = page.slug.replace(/[^a-zA-Z0-9._-]/g, "-");
      await Bun.write(join(dir, "pages", `${safeSlug}.md`), formatMarkdownPage(page));
    }

    await Bun.write(
      join(dir, "diagrams.json"),
      `${JSON.stringify([makeSampleDiagram(now)], null, 2)}\n`,
    );

    return config;
  }

  async deleteInitiative(id: string): Promise<void> {
    const all = await this.listInitiatives();
    if (all.length <= 1) {
      throw new Error("Cannot delete the last remaining initiative.");
    }
    const dir = this.#initiativeDir(id);
    await rm(dir, { recursive: true, force: true });
    const remaining = await this.listInitiatives();
    const indexFile = Bun.file(join(this.#rootDir, "index.json"));
    const current = (await indexFile.exists())
      ? ((await indexFile.json()) as Partial<WorkspaceIndexFile>).activeInitiativeId
      : undefined;
    if (current === id && remaining[0]) {
      await this.setActiveInitiativeId(remaining[0].id);
    }
  }

  async listCustomPlaybooks(): Promise<readonly Playbook[]> {
    const dir = join(this.#rootDir, "playbooks");
    await mkdir(dir, { recursive: true });
    const entries = await readdir(dir);
    const files = entries
      .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml") || f.endsWith(".json"))
      .sort();
    const loaded: Playbook[] = [];
    for (const filename of files) {
      const raw = await Bun.file(join(dir, filename)).text();
      const parsed = (
        filename.endsWith(".json") ? JSON.parse(raw) : YAML.parse(raw)
      ) as Partial<Playbook> | null;
      if (!parsed || typeof parsed !== "object") continue;
      const fallbackId = filename.replace(/\.(yaml|yml|json)$/, "");
      const id = (parsed.id ?? fallbackId).trim();
      if (!id) continue;
      loaded.push({
        id,
        name: parsed.name ?? id,
        description: parsed.description ?? "",
        version: parsed.version ?? "1.0.0",
        planCompiler: parsed.planCompiler ?? DEFAULT_HYPERAGENTIC_PLAYBOOK.planCompiler,
        phases:
          Array.isArray(parsed.phases) && parsed.phases.length > 0
            ? parsed.phases
            : DEFAULT_HYPERAGENTIC_PLAYBOOK.phases,
        templates:
          Array.isArray(parsed.templates) && parsed.templates.length > 0
            ? parsed.templates
            : DEFAULT_DOCUMENT_TEMPLATES,
        source: "custom",
      });
    }
    return loaded;
  }

  async saveCustomPlaybook(playbook: Playbook): Promise<void> {
    const dir = join(this.#rootDir, "playbooks");
    await mkdir(dir, { recursive: true });
    const safeId = playbook.id.replace(/[^a-zA-Z0-9._-]/g, "-");
    const { source: _source, ...serializable } = playbook;
    await Bun.write(join(dir, `${safeId}.yaml`), YAML.stringify(serializable));
  }

  async deleteCustomPlaybook(id: string): Promise<void> {
    const dir = join(this.#rootDir, "playbooks");
    const safeId = id.replace(/[^a-zA-Z0-9._-]/g, "-");
    for (const ext of [".yaml", ".yml", ".json"]) {
      const path = join(dir, `${safeId}${ext}`);
      if (await Bun.file(path).exists()) {
        await unlink(path);
      }
    }
  }

  async getSnapshot(): Promise<WorkspaceSnapshot> {
    const config = await this.ensureInitialized();
    const [
      initiatives,
      customPlaybooks,
      customTemplates,
      pages,
      sources,
      decisions,
      glossary,
      diagrams,
      questions,
      comments,
      inbox,
      signals,
      plan,
      report,
      baseline,
      storedImpactReport,
    ] = await Promise.all([
      this.listInitiatives(),
      this.listCustomPlaybooks(),
      this.listCustomTemplates(),
      this.listPages(),
      this.listSources(),
      this.listDecisions(),
      this.listGlossary(),
      this.listDiagrams(),
      this.listQuestions(),
      this.listComments(),
      this.listInbox(),
      this.listSignals(),
      this.getPlan(),
      this.getReport(),
      this.getDependencyBaseline(),
      this.getImpactReport(),
    ]);

    const playbooks = mergePlaybooks(BUILTIN_PLAYBOOKS, customPlaybooks, customTemplates);
    const playbook = resolvePlaybook(
      config.playbookId,
      playbooks,
      DEFAULT_HYPERAGENTIC_PLAYBOOK,
    );
    const drift = evaluateDependencyDrift(
      { pages, sources, decisions, glossary, diagrams, plan, report },
      baseline,
    );
    const impactReport = evaluateImpactReport({
      pages,
      decisions,
      comments,
      signals,
      questions,
      plan,
      report,
      drift,
      stored: storedImpactReport,
    });

    return {
      config,
      activeInitiativeId: config.id,
      initiatives,
      playbooks,
      playbook,
      templates: playbook.templates,
      pages,
      sources,
      decisions,
      glossary,
      diagrams,
      questions,
      comments,
      inbox,
      signals,
      plan,
      report,
      drift,
      impactReport,
    };
  }

  async getConfig(): Promise<WorkspaceConfig> {
    return this.ensureInitialized();
  }

  async saveConfig(config: WorkspaceConfig): Promise<void> {
    const { dir } = await this.#resolveActiveDir();
    await this.#writeJsonInDir(dir, "workspace.json", config);
  }

  async listCustomTemplates(): Promise<readonly DocumentTemplate[]> {
    const dir = join(this.#rootDir, "templates");
    await mkdir(dir, { recursive: true });
    const entries = await readdir(dir);
    const files = entries
      .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml") || f.endsWith(".json"))
      .sort();
    const loaded: DocumentTemplate[] = [];
    for (const filename of files) {
      const raw = await Bun.file(join(dir, filename)).text();
      const parsed = (
        filename.endsWith(".json") ? JSON.parse(raw) : YAML.parse(raw)
      ) as Partial<DocumentTemplate> | null;
      if (!parsed || typeof parsed !== "object") continue;
      const fallbackId = filename.replace(/\.(yaml|yml|json)$/, "");
      const id = (parsed.id ?? fallbackId).trim();
      if (!id) continue;
      const fallback = DEFAULT_DOCUMENT_TEMPLATES.find((t) => t.id === id);
      loaded.push({
        id,
        label: parsed.label ?? fallback?.label ?? id,
        description: parsed.description ?? fallback?.description ?? "",
        defaultPhase:
          (parsed.defaultPhase as PhaseId | undefined) ??
          fallback?.defaultPhase ??
          "discover",
        defaultSlug: parsed.defaultSlug ?? fallback?.defaultSlug ?? id,
        defaultOrder:
          typeof parsed.defaultOrder === "number"
            ? parsed.defaultOrder
            : (fallback?.defaultOrder ?? 90),
        defaultTitle:
          parsed.defaultTitle ?? fallback?.defaultTitle ?? parsed.label ?? id,
        defaultSummary: parsed.defaultSummary ?? fallback?.defaultSummary ?? "",
        guidance: parsed.guidance ?? fallback?.guidance ?? "",
        initialBody:
          parsed.initialBody ?? fallback?.initialBody ?? "## Overview\n\n",
        autoScaffold: parsed.autoScaffold ?? fallback?.autoScaffold ?? false,
        blocks:
          Array.isArray(parsed.blocks) && parsed.blocks.length > 0
            ? parsed.blocks
            : (fallback?.blocks ?? ["guidance-banner", "markdown-sections"]),
        actions: Array.isArray(parsed.actions)
          ? parsed.actions
          : (fallback?.actions ?? []),
        capabilities: {
          editableMarkdown:
            parsed.capabilities?.editableMarkdown ??
            fallback?.capabilities.editableMarkdown ??
            true,
          sectionComments:
            parsed.capabilities?.sectionComments ??
            fallback?.capabilities.sectionComments ??
            true,
          statusTransitions:
            Array.isArray(parsed.capabilities?.statusTransitions) &&
            parsed.capabilities.statusTransitions.length > 0
              ? parsed.capabilities.statusTransitions
              : (fallback?.capabilities.statusTransitions ?? [
                  "seed",
                  "draft",
                  "review",
                  "approved",
                  "stale",
                ]),
        },
        source: "custom",
      });
    }
    return loaded;
  }

  async saveCustomTemplate(template: DocumentTemplate): Promise<void> {
    const dir = join(this.#rootDir, "templates");
    await mkdir(dir, { recursive: true });
    const safeId = template.id.replace(/[^a-zA-Z0-9._-]/g, "-");
    const { source: _source, ...serializable } = template;
    await Bun.write(join(dir, `${safeId}.yaml`), YAML.stringify(serializable));
  }

  async deleteCustomTemplate(id: string): Promise<void> {
    const dir = join(this.#rootDir, "templates");
    const safeId = id.replace(/[^a-zA-Z0-9._-]/g, "-");
    for (const ext of [".yaml", ".yml", ".json"]) {
      const path = join(dir, `${safeId}${ext}`);
      if (await Bun.file(path).exists()) {
        await unlink(path);
      }
    }
  }

  async listPages(): Promise<readonly PageDocument[]> {
    const { dir } = await this.#resolveActiveDir();
    const pagesDir = join(dir, "pages");
    await mkdir(pagesDir, { recursive: true });
    const entries = await readdir(pagesDir);
    const mdFiles = entries.filter((f) => f.endsWith(".md")).sort();
    const pages = await Promise.all(
      mdFiles.map(async (filename) => {
        const raw = await Bun.file(join(pagesDir, filename)).text();
        return parseMarkdownPage(raw, filename.replace(/\.md$/, ""));
      }),
    );
    return pages.sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
  }

  async savePage(page: PageDocument): Promise<void> {
    const { dir } = await this.#resolveActiveDir();
    const pagesDir = join(dir, "pages");
    await mkdir(pagesDir, { recursive: true });
    const safeSlug = page.slug.replace(/[^a-zA-Z0-9._-]/g, "-");
    await Bun.write(join(pagesDir, `${safeSlug}.md`), formatMarkdownPage(page));
  }

  async deletePage(slug: string): Promise<void> {
    const { dir } = await this.#resolveActiveDir();
    const safeSlug = slug.replace(/[^a-zA-Z0-9._-]/g, "-");
    const path = join(dir, "pages", `${safeSlug}.md`);
    if (await Bun.file(path).exists()) {
      await unlink(path);
    }
  }

  async listSources(): Promise<readonly DiscoverySource[]> {
    return this.#readActiveJson("sources.json", []);
  }

  async saveSources(sources: readonly DiscoverySource[]): Promise<void> {
    await this.#writeActiveJson("sources.json", sources);
  }

  async listDecisions(): Promise<readonly Decision[]> {
    return this.#readActiveJson("decisions.json", []);
  }

  async saveDecisions(decisions: readonly Decision[]): Promise<void> {
    await this.#writeActiveJson("decisions.json", decisions);
  }

  async listGlossary(): Promise<readonly GlossaryTerm[]> {
    return this.#readActiveJson("glossary.json", []);
  }

  async saveGlossary(terms: readonly GlossaryTerm[]): Promise<void> {
    await this.#writeActiveJson("glossary.json", terms);
  }

  async listDiagrams(): Promise<readonly Diagram[]> {
    return this.#readActiveJson("diagrams.json", []);
  }

  async saveDiagrams(diagrams: readonly Diagram[]): Promise<void> {
    await this.#writeActiveJson("diagrams.json", diagrams);
  }

  async listQuestions(): Promise<readonly Question[]> {
    return this.#readActiveJson("questions.json", []);
  }

  async saveQuestions(questions: readonly Question[]): Promise<void> {
    await this.#writeActiveJson("questions.json", questions);
  }

  async listComments(): Promise<readonly Comment[]> {
    return this.#readActiveJson("comments.json", []);
  }

  async saveComments(comments: readonly Comment[]): Promise<void> {
    await this.#writeActiveJson("comments.json", comments);
  }

  #localDir(): string {
    return join(this.#rootDir, ".local");
  }

  async #ensureLocalGitignore(): Promise<void> {
    const localDir = this.#localDir();
    const gi = Bun.file(join(localDir, ".gitignore"));
    if (!(await gi.exists())) {
      await mkdir(localDir, { recursive: true });
      await Bun.write(join(localDir, ".gitignore"), "*\n");
    }
  }

  async listInbox(): Promise<readonly InboxEntry[]> {
    const { id, dir } = await this.#resolveActiveDir();
    const localInboxDir = join(this.#localDir(), "initiatives", id);
    const localFile = Bun.file(join(localInboxDir, "inbox.json"));
    if (await localFile.exists()) {
      return (await localFile.json()) as InboxEntry[];
    }
    // One-time transparent migration from legacy .atelier/initiatives/<id>/inbox.json
    const legacyFile = Bun.file(join(dir, "inbox.json"));
    if (await legacyFile.exists()) {
      const legacy = (await legacyFile.json()) as InboxEntry[];
      await this.saveInbox(legacy);
      await unlink(join(dir, "inbox.json")).catch(() => {});
      return legacy;
    }
    return [];
  }

  async saveInbox(entries: readonly InboxEntry[]): Promise<void> {
    const { id } = await this.#resolveActiveDir();
    await this.#ensureLocalGitignore();
    await this.#writeJsonInDir(join(this.#localDir(), "initiatives", id), "inbox.json", entries);
  }

  // Signals stay workspace-wide under .atelier/.local/ so `atelier listen` receives signals
  // regardless of active initiative while keeping shareable .atelier/ artifacts clean.
  async listSignals(): Promise<readonly Signal[]> {
    const localFile = Bun.file(join(this.#localDir(), "signals.json"));
    if (await localFile.exists()) {
      return (await localFile.json()) as Signal[];
    }
    // One-time transparent migration from legacy .atelier/signals.json
    const legacyFile = Bun.file(join(this.#rootDir, "signals.json"));
    if (await legacyFile.exists()) {
      const legacy = (await legacyFile.json()) as Signal[];
      await this.saveSignals(legacy);
      await unlink(join(this.#rootDir, "signals.json")).catch(() => {});
      return legacy;
    }
    return [];
  }

  async saveSignals(signals: readonly Signal[]): Promise<void> {
    await this.#ensureLocalGitignore();
    await this.#writeJsonInDir(this.#localDir(), "signals.json", signals);
  }

  async getPlan(): Promise<ExecutablePlan | null> {
    return this.#readActiveJson<ExecutablePlan | null>("plan.json", null);
  }

  async savePlan(plan: ExecutablePlan): Promise<void> {
    await this.#writeActiveJson("plan.json", plan);
  }

  async getReport(): Promise<BuildReport | null> {
    return this.#readActiveJson<BuildReport | null>("report.json", null);
  }

  async saveReport(report: BuildReport): Promise<void> {
    await this.#writeActiveJson("report.json", report);
  }

  async getDependencyBaseline(): Promise<DependencyBaseline> {
    return this.#readActiveJson<DependencyBaseline>(
      "dependencies.json",
      emptyDependencyBaseline(),
    );
  }

  async saveDependencyBaseline(baseline: DependencyBaseline): Promise<void> {
    await this.#writeActiveJson("dependencies.json", baseline);
  }

  async getImpactReport(): Promise<ImpactReportDocument | null> {
    return this.#readActiveJson<ImpactReportDocument | null>("impact-report.json", null);
  }

  async saveImpactReport(doc: ImpactReportDocument): Promise<void> {
    await this.#writeActiveJson("impact-report.json", doc);
  }

  async #readActiveJson<T>(filename: string, fallback: T): Promise<T> {
    const { dir } = await this.#resolveActiveDir();
    return this.#readJsonInDir(dir, filename, fallback);
  }

  async #writeActiveJson(filename: string, data: unknown): Promise<void> {
    const { dir } = await this.#resolveActiveDir();
    await this.#writeJsonInDir(dir, filename, data);
  }

  async #readRootJson<T>(filename: string, fallback: T): Promise<T> {
    return this.#readJsonInDir(this.#rootDir, filename, fallback);
  }

  async #writeRootJson(filename: string, data: unknown): Promise<void> {
    await this.#writeJsonInDir(this.#rootDir, filename, data);
  }

  async #readJsonInDir<T>(dir: string, filename: string, fallback: T): Promise<T> {
    const file = Bun.file(join(dir, filename));
    if (!(await file.exists())) {
      return fallback;
    }
    return (await file.json()) as T;
  }

  async #writeJsonInDir(dir: string, filename: string, data: unknown): Promise<void> {
    await mkdir(dir, { recursive: true });
    await Bun.write(join(dir, filename), `${JSON.stringify(data, null, 2)}\n`);
  }
}
