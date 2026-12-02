import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import { ZodError } from "zod";
import {
  CreateApplicationSnapshotSchema,
  CreateCareerEntrySchema,
  CreateResumeSchema,
  JobTypeSchema,
  SaveAiConnectionSchema,
  StartPdfImportRequestSchema,
  StartRepoAnalyzeRequestSchema,
  StartTailorRequestSchema,
  UpdateResumeSchema,
} from "@cavite/contracts";
import {
  compileAndCheckLatex,
  CURATED_GROQ_MODELS,
  generateStandaloneLatex,
  probeProviderConnection,
  PROVIDER_CATALOG,
  runJdTailorAgent,
  runPdfImportAgent,
  runRepoAnalyzeAgent,
} from "@cavite/ai";
import {
  ConflictError,
  FencingError,
  NotFoundError,
  type PgCaviteStore,
} from "@cavite/db";
import { resolveOwnerId, UnauthorizedError } from "./auth.js";

export interface AppOptions {
  store: PgCaviteStore;
  webOrigin?: string;
  probeFn?: (
    provider: "groq" | "openai" | "anthropic" | "gemini",
    key: string,
    model: string
  ) => Promise<{ ok: boolean; provider: string; model: string; message: string }>;
}

export function buildApp(options: AppOptions): FastifyInstance {
  const app = Fastify({ logger: false });
  const { store } = options;
  const probeFn =
    options.probeFn ??
    ((provider, key, model) => probeProviderConnection(provider, key, model));

  const allowedOrigins = (
    options.webOrigin ??
    process.env.WEB_ORIGIN ??
    "http://localhost:5174,http://127.0.0.1:5174"
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  app.register(cors, {
    origin: allowedOrigins,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ZodError) {
      return reply.status(400).send({
        error: "validation_error",
        message: "Request validation failed.",
        issues: err.issues,
      });
    }
    if (err instanceof UnauthorizedError) {
      return reply.status(401).send({ error: "unauthorized", message: err.message });
    }
    if (err instanceof ConflictError || err instanceof FencingError) {
      return reply.status(409).send({ error: "conflict", message: err.message });
    }
    if (err instanceof NotFoundError) {
      return reply.status(404).send({ error: "not_found", message: err.message });
    }
    return reply.status(500).send({
      error: "internal_error",
      message: "Unexpected server error.",
    });
  });

  app.get("/health", async () => ({
    ok: true,
    service: "cavite-api",
    db: process.env.DATABASE_URL ? "postgres" : "pglite-local",
  }));

  // --- Career Library ---

  app.get("/v1/career", async (req) => {
    const ownerId = getOwnerId(req);
    const { type } = req.query as { type?: string };
    return { entries: await store.listCareerEntries(ownerId, type) };
  });

  app.post("/v1/career", async (req, reply) => {
    const ownerId = getOwnerId(req);
    const body = CreateCareerEntrySchema.parse(req.body);
    const entry = await store.createCareerEntry(ownerId, body);
    return reply.status(201).send({ entry });
  });

  app.patch("/v1/career/:id", async (req) => {
    const ownerId = getOwnerId(req);
    const { id } = req.params as { id: string };
    const patch = CreateCareerEntrySchema.partial().parse(req.body);
    return { entry: await store.updateCareerEntry(ownerId, id, patch) };
  });

  app.delete("/v1/career/:id", async (req, reply) => {
    const ownerId = getOwnerId(req);
    const { id } = req.params as { id: string };
    await store.deleteCareerEntry(ownerId, id);
    return reply.status(204).send();
  });

  // --- Resumes & Version History ---

  app.get("/v1/resumes", async (req) => {
    const ownerId = getOwnerId(req);
    return { resumes: await store.listResumes(ownerId) };
  });

  app.get("/v1/resumes/:id", async (req) => {
    const ownerId = getOwnerId(req);
    const { id } = req.params as { id: string };
    return { resume: await store.getResume(ownerId, id) };
  });

  app.post("/v1/resumes", async (req, reply) => {
    const ownerId = getOwnerId(req);
    const body = CreateResumeSchema.parse(req.body);
    const resume = await store.createResume(ownerId, body);
    return reply.status(201).send({ resume });
  });

  app.patch("/v1/resumes/:id", async (req) => {
    const ownerId = getOwnerId(req);
    const { id } = req.params as { id: string };
    const body = UpdateResumeSchema.parse(req.body);
    return { resume: await store.updateResume(ownerId, id, body) };
  });

  app.post("/v1/resumes/:id/restore", async (req) => {
    const ownerId = getOwnerId(req);
    const { id } = req.params as { id: string };
    const { version } = req.body as { version: number };
    return {
      resume: await store.restoreResumeVersion(ownerId, id, Number(version)),
    };
  });

  app.delete("/v1/resumes/:id", async (req, reply) => {
    const ownerId = getOwnerId(req);
    const { id } = req.params as { id: string };
    await store.deleteResume(ownerId, id);
    return reply.status(204).send();
  });

  // --- AI BYOK Settings ---

  app.get("/v1/ai/models", async () => ({
    provider: "groq",
    models: CURATED_GROQ_MODELS,
    catalog: PROVIDER_CATALOG,
  }));

  app.get("/v1/ai/connections", async (req) => {
    const ownerId = await resolveOwnerId(req);
    return { connections: await store.listAiConnections(ownerId) };
  });

  app.post("/v1/ai/connections", async (req, reply) => {
    const ownerId = await resolveOwnerId(req);
    const body = SaveAiConnectionSchema.parse(req.body);
    const connection = await store.saveAiConnection(ownerId, body);
    return reply.status(201).send({ connection });
  });

  app.post("/v1/ai/connections/:id/probe", async (req) => {
    const ownerId = await resolveOwnerId(req);
    const { id } = req.params as { id: string };
    const { provider, key, model } = await store.getDecryptedAiKey(ownerId, id);
    const result = await probeFn(provider, key, model);
    const connection = result.ok
      ? await store.markAiConnectionVerified(ownerId, id)
      : (await store.listAiConnections(ownerId)).find((c) => c.id === id);
    return { probe: result, connection };
  });

  app.delete("/v1/ai/connections/:id", async (req, reply) => {
    const ownerId = getOwnerId(req);
    const { id } = req.params as { id: string };
    await store.revokeAiConnection(ownerId, id);
    return reply.status(204).send();
  });

  // --- Durable Jobs ---

  app.get("/v1/jobs", async (req) => {
    const ownerId = getOwnerId(req);
    return { jobs: await store.listJobs(ownerId) };
  });

  app.get("/v1/jobs/:id", async (req) => {
    const ownerId = getOwnerId(req);
    const { id } = req.params as { id: string };
    return { job: await store.getJob(ownerId, id) };
  });

  app.post("/v1/jobs", async (req, reply) => {
    const ownerId = getOwnerId(req);
    const body = req.body as {
      type: unknown;
      payload?: Record<string, unknown>;
      idempotencyKey?: string;
    };
    const type = JobTypeSchema.parse(body.type);
    const idempotencyKey = body.idempotencyKey || `${type}:${Date.now()}`;
    const job = await store.enqueueJob(
      ownerId,
      type,
      body.payload ?? {},
      idempotencyKey
    );
    return reply.status(202).send({ job });
  });

  app.post("/v1/jobs/:id/cancel", async (req) => {
    const ownerId = getOwnerId(req);
    const { id } = req.params as { id: string };
    return { job: await store.cancelJob(ownerId, id) };
  });

  // --- JD Tailoring Agent Endpoint ---

  app.post("/v1/resumes/:id/tailor", async (req, reply) => {
    const ownerId = getOwnerId(req);
    const { id: resumeId } = req.params as { id: string };
    const body = StartTailorRequestSchema.parse(req.body);

    // Ensure resume exists and belongs to owner before enqueuing
    const resume = await store.getResume(ownerId, resumeId);
    const idempotencyKey = `jd_tailor:${resumeId}:${resume.revision}:${hashText(body.jdText)}`;

    const job = await store.enqueueJob(
      ownerId,
      "jd_tailor",
      {
        resumeId,
        jdText: body.jdText,
        connectionId: body.connectionId,
      },
      idempotencyKey
    );

    // In local dev, run the claimed job asynchronously so UI works with a single `pnpm dev:api` process
    if (process.env.CAVITE_INLINE_WORKER !== "false" && job.status === "queued") {
      void runInlineJob(store);
    }

    return reply.status(202).send({ job });
  });

  // --- GitHub Repo Intelligence Agent Endpoint ---

  app.post("/v1/projects/analyze", async (req, reply) => {
    const ownerId = getOwnerId(req);
    const body = StartRepoAnalyzeRequestSchema.parse(req.body);
    const idempotencyKey = `repo_analyze:${body.repoUrl.trim()}:${body.ref}:${Date.now()}`;

    const job = await store.enqueueJob(
      ownerId,
      "repo_analyze",
      {
        repoUrl: body.repoUrl,
        ref: body.ref,
        connectionId: body.connectionId,
      },
      idempotencyKey
    );

    if (process.env.CAVITE_INLINE_WORKER !== "false" && job.status === "queued") {
      void runInlineJob(store);
    }

    return reply.status(202).send({ job });
  });

  // --- Text-PDF Import Agent Endpoint ---

  app.post("/v1/imports/pdf", async (req, reply) => {
    const ownerId = getOwnerId(req);
    const body = StartPdfImportRequestSchema.parse(req.body);
    const idempotencyKey = `pdf_import:${body.fileName}:${Date.now()}`;

    const job = await store.enqueueJob(
      ownerId,
      "pdf_import",
      { fileName: body.fileName, base64Pdf: body.base64Pdf },
      idempotencyKey
    );

    if (process.env.CAVITE_INLINE_WORKER !== "false" && job.status === "queued") {
      void runInlineJob(store);
    }

    return reply.status(202).send({ job });
  });

  // --- LaTeX Standalone Export & Poppler Checks ---

  app.post("/v1/resumes/:id/export", async (req) => {
    const ownerId = getOwnerId(req);
    const { id: resumeId } = req.params as { id: string };
    const resume = await store.getResume(ownerId, resumeId);
    const texSource =
      resume.sourceMode === "latex" && resume.latexSource.trim()
        ? resume.latexSource
        : generateStandaloneLatex(resume.title, resume.sections);
    const result = await compileAndCheckLatex(texSource);
    return { export: result };
  });

  // --- Immutable Application Snapshots ---

  app.get("/v1/applications", async (req) => {
    const ownerId = await resolveOwnerId(req);
    return { applications: await store.listApplicationSnapshots(ownerId) };
  });

  app.post("/v1/applications", async (req, reply) => {
    const ownerId = await resolveOwnerId(req);
    const body = CreateApplicationSnapshotSchema.parse(req.body);
    const application = await store.createApplicationSnapshot(ownerId, body);
    return reply.status(201).send({ application });
  });

  return app;
}

function getOwnerId(req: FastifyRequest): string {
  const header = req.headers["x-cavite-owner"];
  if (typeof header === "string" && header.trim()) {
    return header.trim();
  }
  return "demo-user";
}

function hashText(text: string): string {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(36);
}

async function runInlineJob(store: PgCaviteStore): Promise<void> {
  const job = await store.claimNextJob(30);
  if (!job) return;

  try {
    const connectionId =
      typeof job.payload.connectionId === "string" && job.payload.connectionId
        ? job.payload.connectionId
        : undefined;

    const groq = connectionId
      ? await store.getDecryptedAiKey(job.ownerId, connectionId).then((k) => ({
          apiKey: k.key,
          model: k.model,
        }))
      : undefined;

    if (job.type === "jd_tailor") {
      const resumeId = String(job.payload.resumeId ?? "");
      const jdText = String(job.payload.jdText ?? "");
      const [resume, careerEntries] = await Promise.all([
        store.getResume(job.ownerId, resumeId),
        store.listCareerEntries(job.ownerId),
      ]);

      const result = await runJdTailorAgent({
        jdText,
        sections: resume.sections,
        careerEntries,
        groq,
        onStage: (stage) => store.heartbeatJob(job.id, job.fencingToken, stage, 30),
      });

      await store.completeJob(
        job.id,
        job.fencingToken,
        "needs_review",
        "diff_ready",
        result as unknown as Record<string, unknown>
      );
      return;
    }

    if (job.type === "repo_analyze") {
      const result = await runRepoAnalyzeAgent({
        repoUrl: String(job.payload.repoUrl ?? ""),
        ref: String(job.payload.ref ?? "HEAD"),
        githubToken: process.env.GITHUB_TOKEN,
        groq,
        onStage: (stage) => store.heartbeatJob(job.id, job.fencingToken, stage, 30),
      });

      await store.completeJob(
        job.id,
        job.fencingToken,
        "needs_review",
        "claims_ready",
        result as unknown as Record<string, unknown>
      );
      return;
    }

    if (job.type === "pdf_import") {
      const existingEntries = await store.listCareerEntries(job.ownerId);
      const result = await runPdfImportAgent({
        fileName: String(job.payload.fileName ?? "resume.pdf"),
        base64Pdf: String(job.payload.base64Pdf ?? ""),
        existingEntries,
        onStage: (stage) => store.heartbeatJob(job.id, job.fencingToken, stage, 30),
      });

      await store.completeJob(
        job.id,
        job.fencingToken,
        "needs_review",
        "candidates_ready",
        result as unknown as Record<string, unknown>
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Background job failed";
    await store.failJob(job.id, job.fencingToken, msg, true).catch(() => {});
  }
}
