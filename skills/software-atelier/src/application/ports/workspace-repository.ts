import type {
  BuildReport,
  Comment,
  Decision,
  DependencyBaseline,
  Diagram,
  DiscoverySource,
  DocumentTemplate,
  EvaluatedImpactReport,
  ExecutablePlan,
  GlossaryTerm,
  ImpactReportDocument,
  InboxEntry,
  InitiativeDriftReport,
  InitiativeSummary,
  PageDocument,
  Playbook,
  Question,
  Signal,
  WorkspaceConfig,
} from "../../model/index.ts";

export interface WorkspaceSnapshot {
  readonly config: WorkspaceConfig;
  readonly activeInitiativeId: string;
  readonly initiatives: readonly InitiativeSummary[];
  readonly playbooks: readonly Playbook[];
  readonly playbook: Playbook;
  readonly templates: readonly DocumentTemplate[];
  readonly pages: readonly PageDocument[];
  readonly sources: readonly DiscoverySource[];
  readonly decisions: readonly Decision[];
  readonly glossary: readonly GlossaryTerm[];
  readonly diagrams: readonly Diagram[];
  readonly questions: readonly Question[];
  readonly comments: readonly Comment[];
  readonly inbox: readonly InboxEntry[];
  readonly signals: readonly Signal[];
  readonly plan: ExecutablePlan | null;
  readonly report: BuildReport | null;
  readonly drift: InitiativeDriftReport;
  readonly impactReport: EvaluatedImpactReport;
}

export interface WorkspaceRepository {
  ensureInitialized(title?: string, goal?: string, playbookId?: string): Promise<WorkspaceConfig>;
  getSnapshot(): Promise<WorkspaceSnapshot>;

  listInitiatives(): Promise<readonly InitiativeSummary[]>;
  getActiveInitiativeId(): Promise<string>;
  setActiveInitiativeId(id: string): Promise<void>;
  createInitiative(input: {
    readonly title: string;
    readonly goal: string;
    readonly playbookId: string;
  }): Promise<WorkspaceConfig>;
  deleteInitiative(id: string): Promise<void>;

  listCustomPlaybooks(): Promise<readonly Playbook[]>;
  saveCustomPlaybook(playbook: Playbook): Promise<void>;
  deleteCustomPlaybook(id: string): Promise<void>;

  getConfig(): Promise<WorkspaceConfig>;
  saveConfig(config: WorkspaceConfig): Promise<void>;

  listCustomTemplates(): Promise<readonly DocumentTemplate[]>;
  saveCustomTemplate(template: DocumentTemplate): Promise<void>;
  deleteCustomTemplate(id: string): Promise<void>;

  listPages(): Promise<readonly PageDocument[]>;
  savePage(page: PageDocument): Promise<void>;
  deletePage(slug: string): Promise<void>;

  listSources(): Promise<readonly DiscoverySource[]>;
  saveSources(sources: readonly DiscoverySource[]): Promise<void>;

  listDecisions(): Promise<readonly Decision[]>;
  saveDecisions(decisions: readonly Decision[]): Promise<void>;

  listGlossary(): Promise<readonly GlossaryTerm[]>;
  saveGlossary(terms: readonly GlossaryTerm[]): Promise<void>;

  listDiagrams(): Promise<readonly Diagram[]>;
  saveDiagrams(diagrams: readonly Diagram[]): Promise<void>;

  listQuestions(): Promise<readonly Question[]>;
  saveQuestions(questions: readonly Question[]): Promise<void>;

  listComments(): Promise<readonly Comment[]>;
  saveComments(comments: readonly Comment[]): Promise<void>;

  listInbox(): Promise<readonly InboxEntry[]>;
  saveInbox(entries: readonly InboxEntry[]): Promise<void>;

  listSignals(): Promise<readonly Signal[]>;
  saveSignals(signals: readonly Signal[]): Promise<void>;

  getPlan(): Promise<ExecutablePlan | null>;
  savePlan(plan: ExecutablePlan): Promise<void>;

  getReport(): Promise<BuildReport | null>;
  saveReport(report: BuildReport): Promise<void>;

  getDependencyBaseline(): Promise<DependencyBaseline>;
  saveDependencyBaseline(baseline: DependencyBaseline): Promise<void>;

  getImpactReport(): Promise<ImpactReportDocument | null>;
  saveImpactReport(doc: ImpactReportDocument): Promise<void>;
}
