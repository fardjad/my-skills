import { watch } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { buildClient } from "../../../scripts/build-client.ts";
import type { AtelierService } from "../../application/atelier-service.ts";
import type { EventBus, LiveEvent } from "../../application/ports/event-bus.ts";
import { ALL_PHASES } from "../../model/index.ts";

const skillRoot = dirname(dirname(dirname(dirname(fileURLToPath(import.meta.url)))));
const assetsDir = join(skillRoot, ".tmp");

const phaseSchema = z.enum(ALL_PHASES);

const configPatchSchema = z.object({
  title: z.string().min(1).optional(),
  goal: z.string().optional(),
  enabledPhases: z.array(phaseSchema).optional(),
});

const sourceAttachmentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  mimeType: z.string(),
  size: z.number().nonnegative(),
  dataUrl: z.string(),
});

const documentTypeSchema = z.string().min(1);

const documentStatusSchema = z.enum(["seed", "draft", "review", "approved", "stale"]);

const templateBlockSchema = z.enum([
  "markdown-sections",
  "guidance-banner",
  "discovery-input",
  "decisions-ledger",
  "diagrams-canvas",
  "glossary-table",
  "executable-plan-spec",
  "build-report-summary",
  "hypothesis-dashboard",
  "phase-questions",
]);

const templateActionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().optional(),
  signalAction: z.enum([
    "comment",
    "batch-comments",
    "answer-question",
    "grill",
    "fetch-source",
    "update-downstream",
    "execute-plan",
    "fix-machinery",
    "self-dev-edit",
  ]),
  prompt: z.string().min(1),
  style: z.enum(["primary", "secondary"]).optional(),
});

const templateUpsertSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().default(""),
  defaultPhase: phaseSchema,
  defaultSlug: z.string().min(1),
  defaultOrder: z.number().default(90),
  defaultTitle: z.string().min(1),
  defaultSummary: z.string().default(""),
  guidance: z.string().default(""),
  initialBody: z.string().default("## Overview\n\n"),
  autoScaffold: z.boolean().default(false),
  blocks: z.array(templateBlockSchema).min(1),
  actions: z.array(templateActionSchema).default([]),
  capabilities: z
    .object({
      editableMarkdown: z.boolean().default(true),
      sectionComments: z.boolean().default(true),
      statusTransitions: z
        .array(documentStatusSchema)
        .min(1)
        .default(["seed", "draft", "review", "approved", "stale"]),
    })
    .default({
      editableMarkdown: true,
      sectionComments: true,
      statusTransitions: ["seed", "draft", "review", "approved", "stale"],
    }),
});

const createInitiativeSchema = z.object({
  title: z.string().min(1),
  goal: z.string().optional(),
  playbookId: z.string().min(1).optional(),
});

const createFromTemplateSchema = z.object({
  templateId: z.string().min(1),
  phase: phaseSchema.optional(),
  title: z.string().optional(),
  slug: z.string().optional(),
});

const pageUpsertSchema = z.object({
  slug: z.string().min(1),
  phase: phaseSchema,
  docType: documentTypeSchema.optional(),
  status: documentStatusSchema.optional(),
  order: z.number().optional(),
  parentSlug: z.string().nullable().optional(),
  dependsOn: z.array(z.string()).optional(),
  title: z.string().min(1),
  summary: z.string().optional(),
  guidance: z.string().optional(),
  body: z.string(),
});

const sourceCreateSchema = z.object({
  title: z.string().min(1),
  kind: z.enum(["note", "link", "upload", "agent-fetch", "hypothesis"]),
  content: z.string(),
  url: z.string().optional(),
  attachments: z.array(sourceAttachmentSchema).optional(),
});

const screenRegionSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  matchedComponents: z.array(z.string()),
  textExcerpt: z.string().optional(),
});

const textSelectionSchema = z.object({
  quote: z.string().min(1),
  prefix: z.string().optional(),
  suffix: z.string().optional(),
  containerComponent: z.string().optional(),
  heading: z.string().optional(),
  pageSlug: z.string().optional(),
});

const commentTargetSchema = z.object({
  kind: z.enum([
    "page",
    "section",
    "diagram",
    "diagram-node",
    "diagram-edge",
    "diagram-region",
    "decision",
    "glossary-term",
    "question",
    "plan-step",
    "ui-element",
    "screen-region",
    "text-selection",
  ]),
  id: z.string().min(1),
  label: z.string().optional(),
  selector: z.string().optional(),
  region: screenRegionSchema.optional(),
  textSelection: textSelectionSchema.optional(),
});

const commentContextSchema = z.object({
  phase: phaseSchema,
  selfDev: z.boolean(),
  uiFrozen: z.boolean().optional(),
  urlPath: z.string().optional(),
  targetExcerpt: z.string().optional(),
  viewport: z.object({ width: z.number(), height: z.number() }).optional(),
});

const commentCreateSchema = z.object({
  phase: phaseSchema,
  target: commentTargetSchema,
  body: z.string().min(1),
  immediate: z.boolean().optional(),
  signalTarget: z.enum(["workspace", "self-dev"]).optional(),
  context: commentContextSchema.optional(),
});

const commentUpdateSchema = z.object({
  body: z.string().min(1).optional(),
  status: z.enum(["draft", "queued", "sent", "resolved"]).optional(),
  resolutionNote: z.string().optional(),
});

const answerQuestionSchema = z.object({
  selectedOptionIds: z.array(z.string()),
  freeText: z.string(),
});

const signalEmitSchema = z.object({
  mode: z.enum(["single", "batch"]),
  signalTarget: z.enum(["workspace", "self-dev"]),
  items: z.array(
    z.object({
      action: z.enum([
        "comment",
        "batch-comments",
        "answer-question",
        "grill",
        "fetch-source",
        "update-downstream",
        "fix-machinery",
        "self-dev-edit",
      ]),
      phase: phaseSchema.optional(),
      target: commentTargetSchema.optional(),
      message: z.string(),
      metadata: z.record(z.string(), z.unknown()).optional(),
    }),
  ),
});

export interface ServerOptions {
  readonly service: AtelierService;
  readonly events: EventBus;
  readonly workspaceDir: string;
  readonly port: number;
  readonly selfDev: boolean;
}

function renderShellHtml(selfDev: boolean): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light dark" />
    <title>Atelier${selfDev ? " (Self-Dev)" : ""}</title>
    <script>
      (() => {
        try {
          const stored = window.localStorage.getItem("atelier-theme");
          const scheme = stored === "light" || stored === "dark" ? stored : null;
          const meta = document.querySelector('meta[name="color-scheme"]');
          if (meta) meta.setAttribute("content", scheme ?? "light dark");
          if (scheme) document.documentElement.dataset.theme = scheme;
          else delete document.documentElement.dataset.theme;
        } catch {}
      })();
    </script>
    <link rel="stylesheet" href="/assets/styles.css" />
  </head>
  <body class="at-page antialiased" data-self-dev="${selfDev ? "true" : "false"}">
    <div id="root"></div>
    <script type="module" src="/assets/client.js"></script>
  </body>
</html>`;
}

export function createAtelierApp(options: ServerOptions): Hono {
  const { service, events, selfDev } = options;
  const app = new Hono();

  app.get("/", (c) => c.html(renderShellHtml(selfDev)));

  app.get("/assets/client.js", async (c) => {
    const file = Bun.file(join(assetsDir, "client.js"));
    if (!(await file.exists())) {
      return c.text("Client bundle not built", 404);
    }
    return new Response(file, {
      headers: {
        "Content-Type": "application/javascript; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  });

  app.get("/assets/styles.css", async (c) => {
    const file = Bun.file(join(assetsDir, "styles.css"));
    if (!(await file.exists())) {
      return c.text("Styles not built", 404);
    }
    return new Response(file, {
      headers: {
        "Content-Type": "text/css; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  });

  app.get("/api/snapshot", async (c) => {
    const snapshot = await service.getSnapshot();
    return c.json({ ...snapshot, selfDev });
  });

  app.get("/api/events", (c) =>
    streamSSE(c, async (stream) => {
      const unsubscribe = events.subscribe((event: LiveEvent) => {
        void stream.writeSSE({
          event: event.type,
          data: JSON.stringify(event),
        });
      });

      await stream.writeSSE({
        event: "connected",
        data: JSON.stringify({ selfDev, at: new Date().toISOString() }),
      });

      await new Promise<void>((resolve) => {
        stream.onAbort(() => {
          unsubscribe();
          resolve();
        });
      });
    }),
  );

  app.patch("/api/config", async (c) => {
    const parsed = configPatchSchema.parse(await c.req.json());
    const config = await service.updateConfig({
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      ...(parsed.goal !== undefined ? { goal: parsed.goal } : {}),
      ...(parsed.enabledPhases !== undefined ? { enabledPhases: parsed.enabledPhases } : {}),
    });
    return c.json(config);
  });

  app.get("/api/playbooks", async (c) => {
    const playbooks = await service.listPlaybooks();
    return c.json({ playbooks });
  });

  app.get("/api/initiatives", async (c) => {
    const [initiatives, config] = await Promise.all([
      service.listInitiatives(),
      service.getSnapshot().then((s) => s.config),
    ]);
    return c.json({ activeInitiativeId: config.id, initiatives });
  });

  app.post("/api/initiatives", async (c) => {
    const parsed = createInitiativeSchema.parse(await c.req.json());
    const config = await service.createInitiative({
      title: parsed.title,
      ...(parsed.goal !== undefined ? { goal: parsed.goal } : {}),
      ...(parsed.playbookId !== undefined ? { playbookId: parsed.playbookId } : {}),
    });
    return c.json(config, 201);
  });

  app.post("/api/initiatives/:id/activate", async (c) => {
    const config = await service.switchInitiative(c.req.param("id"));
    return c.json(config);
  });

  app.delete("/api/initiatives/:id", async (c) => {
    await service.deleteInitiative(c.req.param("id"));
    return c.json({ ok: true });
  });

  app.put("/api/pages/:slug", async (c) => {
    const slug = c.req.param("slug");
    const parsed = pageUpsertSchema.parse({
      ...(await c.req.json()),
      slug,
    });
    const page = await service.upsertPage({
      slug: parsed.slug,
      phase: parsed.phase,
      ...(parsed.docType !== undefined ? { docType: parsed.docType } : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      ...(parsed.order !== undefined ? { order: parsed.order } : {}),
      ...(parsed.parentSlug !== undefined ? { parentSlug: parsed.parentSlug } : {}),
      ...(parsed.dependsOn !== undefined ? { dependsOn: parsed.dependsOn } : {}),
      title: parsed.title,
      summary: parsed.summary ?? "",
      ...(parsed.guidance !== undefined ? { guidance: parsed.guidance } : {}),
      body: parsed.body,
    });
    return c.json(page);
  });

  app.delete("/api/pages/:slug", async (c) => {
    await service.deletePage(c.req.param("slug"));
    return c.json({ ok: true });
  });

  app.get("/api/templates", async (c) => {
    const templates = await service.listTemplates();
    return c.json({ templates });
  });

  app.put("/api/templates/:id", async (c) => {
    const id = c.req.param("id");
    const parsed = templateUpsertSchema.parse({
      ...(await c.req.json()),
      id,
    });
    const template = await service.upsertTemplate({
      id: parsed.id,
      label: parsed.label,
      description: parsed.description,
      defaultPhase: parsed.defaultPhase,
      defaultSlug: parsed.defaultSlug,
      defaultOrder: parsed.defaultOrder,
      defaultTitle: parsed.defaultTitle,
      defaultSummary: parsed.defaultSummary,
      guidance: parsed.guidance,
      initialBody: parsed.initialBody,
      autoScaffold: parsed.autoScaffold,
      blocks: parsed.blocks,
      actions: parsed.actions.map((a) => ({
        id: a.id,
        label: a.label,
        ...(a.description !== undefined ? { description: a.description } : {}),
        signalAction: a.signalAction,
        prompt: a.prompt,
        ...(a.style !== undefined ? { style: a.style } : {}),
      })),
      capabilities: parsed.capabilities,
    });
    return c.json(template);
  });

  app.delete("/api/templates/:id", async (c) => {
    await service.deleteTemplate(c.req.param("id"));
    return c.json({ ok: true });
  });

  app.post("/api/pages/from-template", async (c) => {
    const parsed = createFromTemplateSchema.parse(await c.req.json());
    const page = await service.createPageFromTemplate({
      templateId: parsed.templateId,
      ...(parsed.phase !== undefined ? { phase: parsed.phase } : {}),
      ...(parsed.title !== undefined ? { title: parsed.title } : {}),
      ...(parsed.slug !== undefined ? { slug: parsed.slug } : {}),
    });
    return c.json(page, 201);
  });

  app.post("/api/pages/scaffold", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { phase?: z.infer<typeof phaseSchema> };
    const created = await service.scaffoldMissingTemplates(body.phase);
    return c.json({ created }, 201);
  });

  app.post("/api/sources", async (c) => {
    const parsed = sourceCreateSchema.parse(await c.req.json());
    const source = await service.addSource({
      title: parsed.title,
      kind: parsed.kind,
      content: parsed.content,
      ...(parsed.url !== undefined ? { url: parsed.url } : {}),
      ...(parsed.attachments !== undefined ? { attachments: parsed.attachments } : {}),
    });
    return c.json(source, 201);
  });

  app.post("/api/comments", async (c) => {
    const parsed = commentCreateSchema.parse(await c.req.json());
    const target = {
      kind: parsed.target.kind,
      id: parsed.target.id,
      ...(parsed.target.label !== undefined ? { label: parsed.target.label } : {}),
      ...(parsed.target.selector !== undefined ? { selector: parsed.target.selector } : {}),
      ...(parsed.target.region !== undefined
        ? {
            region: {
              x: parsed.target.region.x,
              y: parsed.target.region.y,
              width: parsed.target.region.width,
              height: parsed.target.region.height,
              matchedComponents: parsed.target.region.matchedComponents,
              ...(parsed.target.region.textExcerpt !== undefined
                ? { textExcerpt: parsed.target.region.textExcerpt }
                : {}),
            },
          }
        : {}),
      ...(parsed.target.textSelection !== undefined
        ? {
            textSelection: {
              quote: parsed.target.textSelection.quote,
              ...(parsed.target.textSelection.prefix !== undefined
                ? { prefix: parsed.target.textSelection.prefix }
                : {}),
              ...(parsed.target.textSelection.suffix !== undefined
                ? { suffix: parsed.target.textSelection.suffix }
                : {}),
              ...(parsed.target.textSelection.containerComponent !== undefined
                ? { containerComponent: parsed.target.textSelection.containerComponent }
                : {}),
              ...(parsed.target.textSelection.heading !== undefined
                ? { heading: parsed.target.textSelection.heading }
                : {}),
              ...(parsed.target.textSelection.pageSlug !== undefined
                ? { pageSlug: parsed.target.textSelection.pageSlug }
                : {}),
            },
          }
        : {}),
    };
    const context = parsed.context
      ? {
          phase: parsed.context.phase,
          selfDev: parsed.context.selfDev,
          ...(parsed.context.uiFrozen !== undefined ? { uiFrozen: parsed.context.uiFrozen } : {}),
          ...(parsed.context.urlPath !== undefined ? { urlPath: parsed.context.urlPath } : {}),
          ...(parsed.context.targetExcerpt !== undefined
            ? { targetExcerpt: parsed.context.targetExcerpt }
            : {}),
          ...(parsed.context.viewport !== undefined ? { viewport: parsed.context.viewport } : {}),
        }
      : undefined;

    const comment = await service.addComment({
      phase: parsed.phase,
      target,
      author: "human",
      body: parsed.body,
      status: parsed.immediate ? "sent" : "queued",
      ...(context ? { context } : {}),
    });

    if (parsed.immediate) {
      const signalTarget =
        parsed.signalTarget ??
        (target.kind === "ui-element" || context?.selfDev ? "self-dev" : "workspace");
      const signal = await service.emitSignal({
        mode: "single",
        signalTarget,
        items: [
          {
            action: signalTarget === "self-dev" ? "self-dev-edit" : "comment",
            phase: parsed.phase,
            target,
            message: parsed.body,
            metadata: {
              commentId: comment.id,
              commentStatus: "sent",
              ...(comment.context ? { context: comment.context } : {}),
            },
          },
        ],
      });
      await service.linkCommentToSignal(comment.id, signal.id);
    }

    return c.json(comment, 201);
  });

  app.patch("/api/comments/:id", async (c) => {
    const parsed = commentUpdateSchema.parse(await c.req.json());
    const updated = await service.updateComment(c.req.param("id"), {
      ...(parsed.body !== undefined ? { body: parsed.body } : {}),
      ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      ...(parsed.resolutionNote !== undefined ? { resolutionNote: parsed.resolutionNote } : {}),
    });
    return c.json(updated);
  });

  app.delete("/api/comments/:id", async (c) => {
    await service.deleteComment(c.req.param("id"));
    return c.json({ ok: true });
  });

  app.post("/api/comments/flush", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      signalTarget?: "workspace" | "self-dev";
    };
    const signal = await service.flushQueuedComments(body.signalTarget ?? "workspace");
    return c.json({ signal });
  });

  app.post("/api/questions/:id/answer", async (c) => {
    const id = c.req.param("id");
    const parsed = answerQuestionSchema.parse(await c.req.json());
    const updated = await service.answerQuestion(
      id,
      parsed.selectedOptionIds,
      parsed.freeText,
      true,
    );
    return c.json(updated);
  });

  app.post("/api/signals", async (c) => {
    const parsed = signalEmitSchema.parse(await c.req.json());
    const signal = await service.emitSignal({
      mode: parsed.mode,
      signalTarget: parsed.signalTarget,
      items: parsed.items.map((item) => ({
        action: item.action,
        message: item.message,
        ...(item.phase !== undefined ? { phase: item.phase } : {}),
        ...(item.target !== undefined
          ? {
              target: {
                kind: item.target.kind,
                id: item.target.id,
                ...(item.target.label !== undefined ? { label: item.target.label } : {}),
                ...(item.target.selector !== undefined ? { selector: item.target.selector } : {}),
                ...(item.target.region !== undefined
                  ? {
                      region: {
                        x: item.target.region.x,
                        y: item.target.region.y,
                        width: item.target.region.width,
                        height: item.target.region.height,
                        matchedComponents: item.target.region.matchedComponents,
                        ...(item.target.region.textExcerpt !== undefined
                          ? { textExcerpt: item.target.region.textExcerpt }
                          : {}),
                      },
                    }
                  : {}),
              },
            }
          : {}),
        ...(item.metadata !== undefined ? { metadata: item.metadata } : {}),
      })),
    });
    return c.json(signal, 201);
  });

  app.post("/api/signals/:id/cancel", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { reason?: string };
    const cancelled = await service.cancelSignal(
      c.req.param("id"),
      body.reason ?? "Dismissed by user in UI",
    );
    return c.json(cancelled);
  });

  app.patch("/api/plan/steps/:id", async (c) => {
    const parsed = z
      .object({
        status: z.enum(["pending", "in-progress", "done", "blocked"]),
        note: z.string().optional(),
      })
      .parse(await c.req.json());
    const plan = await service.updatePlanStepStatus(
      c.req.param("id"),
      parsed.status,
      parsed.note,
    );
    return c.json(plan);
  });

  app.post("/api/plan/execute", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { stepIds?: string[] };
    const signal = await service.emitExecutePlanSignal(body.stepIds);
    return c.json({ signal }, signal ? 201 : 200);
  });

  app.get("/api/drift", async (c) => {
    const drift = await service.getDriftReport();
    return c.json(drift);
  });

  app.post("/api/drift/reconcile", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      artifactIds?: string[];
      mode?: "mark-synced" | "signal-agent";
    };
    if (body.mode === "mark-synced") {
      const drift = await service.markArtifactsReconciled(body.artifactIds);
      return c.json({ drift });
    }
    const signal = await service.emitReconcileSignal(body.artifactIds);
    return c.json({ signal }, signal ? 201 : 200);
  });

  app.get("/api/impact-report", async (c) => {
    const report = await service.getImpactReport();
    return c.json(report);
  });

  app.put("/api/impact-report", async (c) => {
    const parsed = z
      .object({
        summary: z.string(),
        overallVerdict: z
          .enum(["validated", "partial", "not-validated", "insufficient-data"])
          .nullable()
          .optional(),
        recordedMeasures: z.array(
          z.object({
            id: z.string().min(1),
            metric: z.string().min(1),
            target: z.string().min(1),
            baseline: z.string().optional(),
            timeframe: z.string().optional(),
            dataSource: z.string().optional(),
            extractionTool: z.string().optional(),
            observed: z.string(),
            status: z.enum(["met", "at-risk", "missed", "pending"]),
            evidence: z.string().optional(),
            numericValue: z.number().optional(),
            numericTarget: z.number().optional(),
            unit: z.string().optional(),
          }),
        ),
      })
      .parse(await c.req.json());

    const saved = await service.saveImpactReport({
      summary: parsed.summary,
      ...(parsed.overallVerdict !== undefined ? { overallVerdict: parsed.overallVerdict } : {}),
      recordedMeasures: parsed.recordedMeasures.map((m) => ({
        id: m.id,
        metric: m.metric,
        target: m.target,
        observed: m.observed,
        status: m.status,
        ...(m.baseline !== undefined ? { baseline: m.baseline } : {}),
        ...(m.timeframe !== undefined ? { timeframe: m.timeframe } : {}),
        ...(m.dataSource !== undefined ? { dataSource: m.dataSource } : {}),
        ...(m.extractionTool !== undefined ? { extractionTool: m.extractionTool } : {}),
        ...(m.evidence !== undefined ? { evidence: m.evidence } : {}),
        ...(m.numericValue !== undefined ? { numericValue: m.numericValue } : {}),
        ...(m.numericTarget !== undefined ? { numericTarget: m.numericTarget } : {}),
        ...(m.unit !== undefined ? { unit: m.unit } : {}),
      })),
    });
    return c.json(saved);
  });

  app.post("/api/inbox/read", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { id?: string };
    await service.markInboxRead(body.id);
    return c.json({ ok: true });
  });

  return app;
}

export async function startAtelierServer(options: ServerOptions): Promise<{
  readonly server: ReturnType<typeof Bun.serve>;
  readonly close: () => void;
}> {
  await options.service.init();
  await buildClient();

  const app = createAtelierApp(options);
  const server = Bun.serve({
    port: options.port,
    fetch: app.fetch,
    idleTimeout: 255,
  });

  // Watch .atelier/ so CLI writes from external agent processes live-refresh the UI.
  let wsTimer: ReturnType<typeof setTimeout> | undefined;
  const wsWatcher = watch(options.workspaceDir, { recursive: true }, () => {
    clearTimeout(wsTimer);
    wsTimer = setTimeout(() => {
      options.events.publish({
        type: "workspace-updated",
        at: new Date().toISOString(),
        reason: "filesystem-change",
      });
    }, 80);
  });

  // In --self-dev mode, watch Atelier's own client source and hot-rebuild + reload.
  let clientWatcher: ReturnType<typeof watch> | undefined;
  if (options.selfDev) {
    let buildTimer: ReturnType<typeof setTimeout> | undefined;
    const clientSrc = join(skillRoot, "src/infrastructure/web/client");
    clientWatcher = watch(clientSrc, { recursive: true }, (_event, filename) => {
      clearTimeout(buildTimer);
      buildTimer = setTimeout(async () => {
        try {
          await buildClient();
          options.events.publish({
            type: "hmr-reload",
            at: new Date().toISOString(),
            ...(filename ? { file: String(filename) } : {}),
          });
        } catch (err) {
          console.error("[self-dev] rebuild failed:", err);
        }
      }, 120);
    });
  }

  return {
    server,
    close: () => {
      wsWatcher.close();
      clientWatcher?.close();
      server.stop();
    },
  };
}
