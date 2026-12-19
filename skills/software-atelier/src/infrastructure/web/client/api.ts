import type { WorkspaceSnapshot } from "../../../application/ports/workspace-repository.ts";
import type {
  Comment,
  CommentContext,
  CommentTarget,
  DocumentStatus,
  DocumentTemplate,
  DocumentType,
  EvaluatedImpactReport,
  ExecutablePlan,
  ImpactVerdict,
  PageDocument,
  PhaseId,
  PlanStepStatus,
  RecordedImpactMeasure,
  SignalAction,
  SourceAttachment,
} from "../../../model/index.ts";

export interface ClientSnapshot extends WorkspaceSnapshot {
  readonly selfDev: boolean;
}

async function requestJson(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Request failed (${res.status}): ${detail || res.statusText}`);
  }
  return res;
}

export async function fetchSnapshot(): Promise<ClientSnapshot> {
  const res = await requestJson("/api/snapshot", { cache: "no-store" });
  return (await res.json()) as ClientSnapshot;
}

export async function patchConfig(patch: {
  title?: string;
  goal?: string;
  enabledPhases?: readonly PhaseId[];
}): Promise<void> {
  await requestJson("/api/config", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
}

export async function savePage(input: {
  slug: string;
  phase: PhaseId;
  docType?: DocumentType;
  status?: DocumentStatus;
  order?: number;
  title: string;
  summary: string;
  guidance?: string;
  body: string;
}): Promise<PageDocument> {
  const res = await requestJson(`/api/pages/${encodeURIComponent(input.slug)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return (await res.json()) as PageDocument;
}

export async function createInitiative(input: {
  readonly title: string;
  readonly goal?: string;
  readonly playbookId?: string;
}): Promise<void> {
  await requestJson("/api/initiatives", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function activateInitiative(id: string): Promise<void> {
  await requestJson(`/api/initiatives/${encodeURIComponent(id)}/activate`, {
    method: "POST",
  });
}

export async function deleteInitiative(id: string): Promise<void> {
  await requestJson(`/api/initiatives/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function deletePage(slug: string): Promise<void> {
  await requestJson(`/api/pages/${encodeURIComponent(slug)}`, {
    method: "DELETE",
  });
}

export async function createPageFromTemplate(input: {
  readonly templateId: DocumentType;
  readonly phase?: PhaseId;
  readonly title?: string;
  readonly slug?: string;
}): Promise<PageDocument> {
  const res = await requestJson("/api/pages/from-template", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return (await res.json()) as PageDocument;
}

export async function saveTemplate(
  template: Omit<DocumentTemplate, "source">,
): Promise<DocumentTemplate> {
  const res = await requestJson(`/api/templates/${encodeURIComponent(template.id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(template),
  });
  return (await res.json()) as DocumentTemplate;
}

export async function deleteTemplate(id: string): Promise<void> {
  await requestJson(`/api/templates/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function scaffoldTemplates(phase?: PhaseId): Promise<void> {
  await requestJson("/api/pages/scaffold", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(phase ? { phase } : {}),
  });
}

export async function createSource(input: {
  title: string;
  kind: "note" | "link" | "upload" | "agent-fetch" | "hypothesis";
  content: string;
  url?: string;
  attachments?: readonly SourceAttachment[];
}): Promise<void> {
  await requestJson("/api/sources", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function postComment(input: {
  phase: PhaseId;
  target: CommentTarget;
  body: string;
  immediate?: boolean;
  signalTarget?: "workspace" | "self-dev";
  context?: CommentContext;
}): Promise<void> {
  await requestJson("/api/comments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function updateComment(
  id: string,
  patch: {
    body?: string;
    status?: Comment["status"];
    resolutionNote?: string;
  },
): Promise<void> {
  await requestJson(`/api/comments/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
}

export async function deleteComment(id: string): Promise<void> {
  await requestJson(`/api/comments/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function flushComments(signalTarget: "workspace" | "self-dev" = "workspace"): Promise<void> {
  await requestJson("/api/comments/flush", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ signalTarget }),
  });
}

export async function answerQuestion(
  id: string,
  selectedOptionIds: readonly string[],
  freeText: string,
): Promise<void> {
  await requestJson(`/api/questions/${encodeURIComponent(id)}/answer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ selectedOptionIds, freeText }),
  });
}

export async function emitSignal(input: {
  mode: "single" | "batch";
  signalTarget: "workspace" | "self-dev";
  items: readonly {
    action: SignalAction;
    phase?: PhaseId;
    target?: CommentTarget;
    message: string;
    metadata?: Record<string, unknown>;
  }[];
}): Promise<void> {
  await requestJson("/api/signals", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function cancelSignal(id: string, reason?: string): Promise<void> {
  await requestJson(`/api/signals/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(reason ? { reason } : {}),
  });
}

export async function updatePlanStep(
  stepId: string,
  status: PlanStepStatus,
  note?: string,
): Promise<ExecutablePlan> {
  const res = await requestJson(`/api/plan/steps/${encodeURIComponent(stepId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status, ...(note !== undefined ? { note } : {}) }),
  });
  return (await res.json()) as ExecutablePlan;
}

export async function executePlanSteps(stepIds?: readonly string[]): Promise<void> {
  await requestJson("/api/plan/execute", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(stepIds ? { stepIds } : {}),
  });
}

export async function reconcileDrift(input: {
  readonly artifactIds?: readonly string[];
  readonly mode: "mark-synced" | "signal-agent";
}): Promise<void> {
  await requestJson("/api/drift/reconcile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function saveImpactReport(input: {
  readonly summary: string;
  readonly overallVerdict?: ImpactVerdict | null;
  readonly recordedMeasures: readonly RecordedImpactMeasure[];
}): Promise<EvaluatedImpactReport> {
  const res = await requestJson("/api/impact-report", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return (await res.json()) as EvaluatedImpactReport;
}

export async function markInboxRead(id?: string): Promise<void> {
  await requestJson("/api/inbox/read", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(id ? { id } : {}),
  });
}
