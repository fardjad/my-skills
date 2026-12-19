#!/usr/bin/env bun
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { AtelierService } from "./application/atelier-service.ts";
import { InMemoryEventBus } from "./infrastructure/events/in-memory-event-bus.ts";
import { FilesystemWorkspaceRepository } from "./infrastructure/persistence/filesystem-workspace-repository.ts";
import { startAtelierServer } from "./infrastructure/web/server.ts";
import type {
  BuildReport,
  Diagram,
  DiscoverySource,
  DocumentTemplate,
  ExecutablePlan,
  PageDocument,
  PhaseId,
  Question,
  SignalTarget,
} from "./model/index.ts";

function resolveWorkspaceDir(flag?: string): string {
  return resolve(flag ?? process.env.ATELIER_WORKSPACE ?? ".atelier");
}

async function readJsonArg(value: string): Promise<unknown> {
  const trimmed = value.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return JSON.parse(trimmed);
  }
  const file = Bun.file(value);
  if (await file.exists()) {
    return file.json();
  }
  return JSON.parse(value);
}

async function main(): Promise<void> {
  const [command, ...rest] = Bun.argv.slice(2);

  if (!command || command === "--help" || command === "-h") {
    console.log(`Atelier CLI — Interactive human-agent software workspace

Commands:
  serve [--workspace <dir>] [--port <n>] [--self-dev]
  listen [--workspace <dir>] [--target workspace|self-dev] [--once]
  ack <signal-id> --summary <text> [--workspace <dir>]
  init [--title <t>] [--goal <g>] [--playbook <id>] [--workspace <dir>]
  update-config [--title <t>] [--goal <g>] [--phases discover,discuss,model,plan,report] [--workspace <dir>]
  list-playbooks [--workspace <dir>]
  list-initiatives [--workspace <dir>]
  new-initiative --title <t> [--goal <g>] [--playbook <id>] [--workspace <dir>]
  use-initiative --id <initiative-id> [--workspace <dir>]
  snapshot [--workspace <dir>]
  add-source --title <t> [--kind note|link|upload|agent-fetch|hypothesis] [--url <u>] --body <b> [--workspace <dir>]
  upsert-page --slug <s> --phase <p> --title <t> [--type <docType>] [--status seed|draft|review|approved|stale] [--order <n>] [--parent <slug>] [--depends-on a,b] --summary <s> --body <b>
  delete-page --slug <s> [--workspace <dir>]
  list-templates [--workspace <dir>]
  upsert-template --json <path-or-json> [--workspace <dir>]
  delete-template --id <template-id> [--workspace <dir>]
  scaffold-docs [--phase <p>] [--workspace <dir>]
  upsert-decision --title <t> --verdict <v> --rationale <r> --reversal-cost cheap|hard [--id <id>] [--depends-on a,b]
  upsert-glossary --area <a> --term <t> --definition <d>
  upsert-diagram --json <path-or-json>
  upsert-question --json <path-or-json>
  save-plan --json <path-or-json>
  get-plan [--workspace <dir>]
  submit-report --json <path-or-json>
  drift [--workspace <dir>]
  reconcile [--ids id1,id2] [--workspace <dir>]
`);
    return;
  }

  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      workspace: { type: "string", short: "w" },
      port: { type: "string", short: "p" },
      "self-dev": { type: "boolean", default: false },
      target: { type: "string" },
      once: { type: "boolean", default: false },
      summary: { type: "string" },
      title: { type: "string" },
      goal: { type: "string" },
      playbook: { type: "string" },
      phases: { type: "string" },
      kind: { type: "string" },
      url: { type: "string" },
      slug: { type: "string" },
      phase: { type: "string" },
      type: { type: "string" },
      status: { type: "string" },
      order: { type: "string" },
      parent: { type: "string" },
      body: { type: "string" },
      id: { type: "string" },
      verdict: { type: "string" },
      rationale: { type: "string" },
      "reversal-cost": { type: "string" },
      "depends-on": { type: "string" },
      area: { type: "string" },
      term: { type: "string" },
      definition: { type: "string" },
      json: { type: "string" },
    },
  });

  const workspaceDir = resolveWorkspaceDir(values.workspace);
  const repo = new FilesystemWorkspaceRepository(workspaceDir);
  const events = new InMemoryEventBus();
  const service = new AtelierService(repo, events);

  switch (command) {
    case "serve": {
      const port = Number(values.port ?? 4173);
      const selfDev = Boolean(values["self-dev"]);
      const { server } = await startAtelierServer({
        service,
        events,
        workspaceDir,
        port,
        selfDev,
      });
      console.log(
        `Atelier running at http://localhost:${server.port} (workspace: ${workspaceDir}${selfDev ? ", self-dev HMR enabled" : ""})`,
      );
      break;
    }

    case "listen": {
      const target = values.target as SignalTarget | undefined;
      const once = Boolean(values.once);
      const seen = new Set<string>();

      for (;;) {
        const pending = await service.listPendingSignals(target);
        for (const sig of pending) {
          if (!seen.has(sig.id)) {
            seen.add(sig.id);
            // Claim the signal as acknowledged ("agent working") immediately on pickup
            // so the UI transitions from Waiting for Agent -> Agent Working and duplicate
            // listeners never re-claim the same signal.
            const claimed = await service.acknowledgeSignal(sig.id);
            console.log(JSON.stringify(claimed));
            if (once) return;
          }
        }
        await Bun.sleep(500);
      }
    }

    case "ack": {
      const id = positionals[0];
      if (!id || !values.summary) {
        throw new Error("Usage: atelier ack <signal-id> --summary <text>");
      }
      const completed = await service.completeSignal(id, values.summary);
      console.log(JSON.stringify(completed, null, 2));
      break;
    }

    case "init": {
      const config = await service.init(values.title, values.goal, values.playbook);
      console.log(JSON.stringify(config, null, 2));
      break;
    }

    case "update-config": {
      const config = await service.updateConfig({
        ...(values.title ? { title: values.title } : {}),
        ...(values.goal ? { goal: values.goal } : {}),
        ...(values.phases
          ? {
              enabledPhases: values.phases
                .split(",")
                .map((p) => p.trim())
                .filter(Boolean) as PhaseId[],
            }
          : {}),
      });
      console.log(JSON.stringify(config, null, 2));
      break;
    }

    case "add-source": {
      if (!values.title) throw new Error("Required: --title <title>");
      const src = await service.addSource({
        title: values.title,
        kind: (values.kind as DiscoverySource["kind"] | undefined) ?? "note",
        content: values.body ?? "",
        ...(values.url ? { url: values.url } : {}),
      });
      console.log(JSON.stringify(src, null, 2));
      break;
    }

    case "list-playbooks": {
      const playbooks = await service.listPlaybooks();
      console.log(JSON.stringify({ playbooks }, null, 2));
      break;
    }

    case "list-initiatives": {
      const initiatives = await service.listInitiatives();
      console.log(JSON.stringify({ initiatives }, null, 2));
      break;
    }

    case "new-initiative": {
      if (!values.title) throw new Error("Required: --title <title>");
      const created = await service.createInitiative({
        title: values.title,
        ...(values.goal ? { goal: values.goal } : {}),
        ...(values.playbook ? { playbookId: values.playbook } : {}),
      });
      console.log(JSON.stringify(created, null, 2));
      break;
    }

    case "use-initiative": {
      if (!values.id) throw new Error("Required: --id <initiative-id>");
      const switched = await service.switchInitiative(values.id);
      console.log(JSON.stringify(switched, null, 2));
      break;
    }

    case "snapshot": {
      const snap = await service.getSnapshot();
      console.log(JSON.stringify(snap, null, 2));
      break;
    }

    case "upsert-page": {
      if (!values.slug || !values.phase || !values.title) {
        throw new Error("Required: --slug, --phase, --title");
      }
      const page = await service.upsertPage({
        slug: values.slug,
        phase: values.phase as PhaseId,
        ...(values.type ? { docType: values.type as PageDocument["docType"] } : {}),
        ...(values.status ? { status: values.status as PageDocument["status"] } : {}),
        ...(values.order !== undefined ? { order: Number(values.order) } : {}),
        ...(values.parent !== undefined ? { parentSlug: values.parent || null } : {}),
        ...(values["depends-on"]
          ? {
              dependsOn: values["depends-on"]
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            }
          : {}),
        title: values.title,
        summary: values.summary ?? "",
        body: values.body ?? "",
      });
      console.log(JSON.stringify(page, null, 2));
      break;
    }

    case "delete-page": {
      if (!values.slug) throw new Error("Required: --slug <slug>");
      await service.deletePage(values.slug);
      console.log(JSON.stringify({ ok: true, slug: values.slug }));
      break;
    }

    case "list-templates": {
      const templates = await service.listTemplates();
      console.log(JSON.stringify({ templates }, null, 2));
      break;
    }

    case "upsert-template": {
      if (!values.json) throw new Error("Required: --json <path-or-json>");
      const tpl = (await readJsonArg(values.json)) as Omit<DocumentTemplate, "source">;
      const saved = await service.upsertTemplate(tpl);
      console.log(JSON.stringify(saved, null, 2));
      break;
    }

    case "delete-template": {
      if (!values.id) throw new Error("Required: --id <template-id>");
      await service.deleteTemplate(values.id);
      console.log(JSON.stringify({ ok: true, id: values.id }));
      break;
    }

    case "scaffold-docs": {
      const created = await service.scaffoldMissingTemplates(
        values.phase as PhaseId | undefined,
      );
      console.log(JSON.stringify({ created }, null, 2));
      break;
    }

    case "upsert-decision": {
      if (!values.title || !values.verdict) {
        throw new Error("Required: --title, --verdict");
      }
      const decision = await service.upsertDecision({
        ...(values.id ? { id: values.id } : {}),
        title: values.title,
        verdict: values.verdict,
        rationale: values.rationale ?? "",
        reversalCost: (values["reversal-cost"] as "cheap" | "hard" | undefined) ?? "cheap",
        dependsOn: values["depends-on"]
          ? values["depends-on"].split(",").map((s) => s.trim()).filter(Boolean)
          : [],
      });
      console.log(JSON.stringify(decision, null, 2));
      break;
    }

    case "upsert-glossary": {
      if (!values.term || !values.definition) {
        throw new Error("Required: --term, --definition");
      }
      const term = await service.upsertGlossaryTerm({
        ...(values.id ? { id: values.id } : {}),
        area: values.area ?? "core",
        term: values.term,
        definition: values.definition,
      });
      console.log(JSON.stringify(term, null, 2));
      break;
    }

    case "upsert-diagram": {
      if (!values.json) throw new Error("Required: --json <path-or-json>");
      const data = (await readJsonArg(values.json)) as Omit<Diagram, "updatedAt">;
      const diagram = await service.upsertDiagram(data);
      console.log(JSON.stringify(diagram, null, 2));
      break;
    }

    case "upsert-question": {
      if (!values.json) throw new Error("Required: --json <path-or-json>");
      const data = (await readJsonArg(values.json)) as Omit<Question, "status" | "createdAt">;
      const question = await service.upsertQuestion(data);
      console.log(JSON.stringify(question, null, 2));
      break;
    }

    case "save-plan": {
      if (!values.json) throw new Error("Required: --json <path-or-json>");
      const data = (await readJsonArg(values.json)) as Omit<ExecutablePlan, "updatedAt">;
      const plan = await service.savePlan(data);
      console.log(JSON.stringify(plan, null, 2));
      break;
    }

    case "get-plan": {
      const snap = await service.getSnapshot();
      console.log(JSON.stringify(snap.plan, null, 2));
      break;
    }

    case "complete-step": {
      const stepId = positionals[0] ?? values.id;
      if (!stepId) throw new Error("Usage: atelier complete-step <step-id> [--status done|in-progress|pending|blocked] [--summary <note>]");
      const status = (values.status ?? "done") as "pending" | "in-progress" | "done" | "blocked";
      const plan = await service.updatePlanStepStatus(stepId, status, values.summary);
      console.log(JSON.stringify(plan, null, 2));
      break;
    }

    case "submit-report": {
      if (!values.json) throw new Error("Required: --json <path-or-json>");
      const data = (await readJsonArg(values.json)) as Omit<BuildReport, "updatedAt">;
      const report = await service.saveReport(data);
      console.log(JSON.stringify(report, null, 2));
      break;
    }

    case "drift": {
      const drift = await service.getDriftReport();
      console.log(JSON.stringify(drift, null, 2));
      break;
    }

    case "reconcile": {
      const ids = values.id
        ? values.id
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : positionals.length > 0
          ? positionals
          : undefined;
      const drift = await service.markArtifactsReconciled(ids);
      console.log(JSON.stringify(drift, null, 2));
      break;
    }

    case "impact-report": {
      const report = await service.getImpactReport();
      console.log(JSON.stringify(report, null, 2));
      break;
    }

    case "save-impact-report": {
      if (!values.json) throw new Error("Required: --json <path-or-json>");
      const data = (await readJsonArg(values.json)) as Parameters<
        typeof service.saveImpactReport
      >[0];
      const report = await service.saveImpactReport(data);
      console.log(JSON.stringify(report, null, 2));
      break;
    }

    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
