import type { Job, JobType } from "@cavite/contracts";
import {
  compileAndCheckLatex,
  generateStandaloneLatex,
  runJdTailorAgent,
  runPdfImportAgent,
  runRepoAnalyzeAgent,
} from "@cavite/ai";
import { createDbHandle, FencingError, PgCaviteStore } from "@cavite/db";

export interface JobContext {
  job: Job;
  checkpoint: (substate: string) => Promise<void>;
}

export interface JobOutcome {
  status: "needs_review" | "succeeded";
  substate: string;
  result: Record<string, unknown>;
}

export type JobHandler = (ctx: JobContext) => Promise<JobOutcome>;

export type HandlerMap = Partial<Record<JobType, JobHandler>>;

/**
 * Registers all built-in agentic job handlers against a PgCaviteStore.
 */
export function createWorkerHandlers(store: PgCaviteStore): HandlerMap {
  return {
    jd_tailor: async ({ job, checkpoint }) => {
      const resumeId = String(job.payload.resumeId ?? "");
      const jdText = String(job.payload.jdText ?? "");
      const connectionId =
        typeof job.payload.connectionId === "string" && job.payload.connectionId
          ? job.payload.connectionId
          : undefined;

      const [resume, careerEntries] = await Promise.all([
        store.getResume(job.ownerId, resumeId),
        store.listCareerEntries(job.ownerId),
      ]);

      const groq = connectionId
        ? await store.getDecryptedAiKey(job.ownerId, connectionId).then((k) => ({
            apiKey: k.key,
            model: k.model,
          }))
        : undefined;

      const result = await runJdTailorAgent({
        jdText,
        sections: resume.sections,
        careerEntries,
        groq,
        onStage: checkpoint,
      });

      return {
        status: "needs_review",
        substate: "diff_ready",
        result: result as unknown as Record<string, unknown>,
      };
    },
    repo_analyze: async ({ job, checkpoint }) => {
      const repoUrl = String(job.payload.repoUrl ?? "");
      const ref = String(job.payload.ref ?? "HEAD");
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

      const result = await runRepoAnalyzeAgent({
        repoUrl,
        ref,
        githubToken: process.env.GITHUB_TOKEN,
        groq,
        onStage: checkpoint,
      });

      return {
        status: "needs_review",
        substate: "claims_ready",
        result: result as unknown as Record<string, unknown>,
      };
    },
    pdf_import: async ({ job, checkpoint }) => {
      const existingEntries = await store.listCareerEntries(job.ownerId);
      const result = await runPdfImportAgent({
        fileName: String(job.payload.fileName ?? "resume.pdf"),
        base64Pdf: String(job.payload.base64Pdf ?? ""),
        existingEntries,
        onStage: checkpoint,
      });
      return {
        status: "needs_review",
        substate: "candidates_ready",
        result: result as unknown as Record<string, unknown>,
      };
    },
    latex_compile: async ({ job, checkpoint }) => {
      await checkpoint("compiling_tex");
      const resumeId = String(job.payload.resumeId ?? "");
      const resume = await store.getResume(job.ownerId, resumeId);
      const texSource =
        resume.sourceMode === "latex" && resume.latexSource.trim()
          ? resume.latexSource
          : generateStandaloneLatex(resume.title, resume.sections);
      const result = await compileAndCheckLatex(texSource);
      return {
        status: "succeeded",
        substate: "ready",
        result: result as unknown as Record<string, unknown>,
      };
    },
  };
}

/**
 * Claims and executes a single job from PostgreSQL, maintaining lease heartbeats
 * and fencing token checks so stalled workers cannot corrupt newer runs.
 */
export async function processNextJob(
  store: PgCaviteStore,
  handlers: HandlerMap,
  leaseSeconds = 30
): Promise<boolean> {
  const job = await store.claimNextJob(leaseSeconds);
  if (!job) return false;

  const handler = handlers[job.type];
  if (!handler) {
    await store.failJob(
      job.id,
      job.fencingToken,
      `No handler registered for job type "${job.type}".`,
      false
    );
    return true;
  }

  // Heartbeat every 1/3 of the lease duration to keep the lease alive
  const heartbeatIntervalMs = Math.max(1000, Math.floor((leaseSeconds * 1000) / 3));
  const timer = setInterval(() => {
    void store.heartbeatJob(job.id, job.fencingToken, undefined, leaseSeconds).catch(() => {
      // If fencing failed, the final complete/fail call will also fence out cleanly.
    });
  }, heartbeatIntervalMs);

  try {
    const outcome = await handler({
      job,
      checkpoint: (substate) =>
        store.heartbeatJob(job.id, job.fencingToken, substate, leaseSeconds),
    });
    await store.completeJob(
      job.id,
      job.fencingToken,
      outcome.status,
      outcome.substate,
      outcome.result
    );
  } catch (err) {
    if (err instanceof FencingError) {
      return true;
    }
    const msg = err instanceof Error ? err.message : "Unknown worker error";
    await store.failJob(job.id, job.fencingToken, msg, true).catch(() => {});
  } finally {
    clearInterval(timer);
  }

  return true;
}

// Run polling loop only when executed directly as the worker entrypoint
if (import.meta.url === `file://${process.argv[1]}`) {
  const dbHandle = await createDbHandle({
    pgliteDir: process.env.CAVITE_PGLITE_DIR ?? "memory://",
  });
  const store = new PgCaviteStore(dbHandle.db, process.env.AI_ENCRYPTION_KEY);

  console.log("[cavite-worker] Polling durable jobs queue...");
  const handlers = createWorkerHandlers(store);
  const poll = async () => {
    try {
      const processed = await processNextJob(store, handlers);
      setTimeout(poll, processed ? 100 : 1500);
    } catch (err) {
      console.error("[cavite-worker] Poll error:", err);
      setTimeout(poll, 3000);
    }
  };
  void poll();
}
