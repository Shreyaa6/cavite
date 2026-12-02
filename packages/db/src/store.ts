import crypto from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import type {
  AiConnectionView,
  ApplicationSnapshot,
  CareerEntry,
  CreateApplicationSnapshot,
  CreateCareerEntry,
  CreateResume,
  Job,
  JobStatus,
  JobType,
  ProviderId,
  Resume,
  ResumeVersion,
  SaveAiConnection,
  UpdateResume,
} from "@cavite/contracts";
import { decryptSecret, encryptSecret, maskApiKey } from "@cavite/ai";
import type { CaviteDb } from "./client.js";
import {
  aiConnections,
  applicationSnapshots,
  careerEntries,
  jobs,
  resumes,
  resumeVersions,
} from "./schema.js";

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

export class FencingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FencingError";
  }
}

/**
 * PostgreSQL + Drizzle implementation of Cavite's owner-scoped store and durable job queue.
 */
export class PgCaviteStore {
  private encryptionKey: string;

  constructor(
    private db: CaviteDb,
    encryptionKeyBase64?: string
  ) {
    this.encryptionKey =
      encryptionKeyBase64 || crypto.randomBytes(32).toString("base64");
  }

  // --- Career Library ---

  async listCareerEntries(ownerId: string, type?: string): Promise<CareerEntry[]> {
    const rows = await this.db
      .select()
      .from(careerEntries)
      .where(
        type
          ? and(eq(careerEntries.ownerId, ownerId), eq(careerEntries.type, type))
          : eq(careerEntries.ownerId, ownerId)
      )
      .orderBy(desc(careerEntries.updatedAt));

    return rows.map(toCareerEntry);
  }

  async createCareerEntry(
    ownerId: string,
    input: CreateCareerEntry
  ): Promise<CareerEntry> {
    const id = crypto.randomUUID();
    const [row] = await this.db
      .insert(careerEntries)
      .values({
        id,
        ownerId,
        type: input.type,
        title: input.title,
        organization: input.organization,
        dateRange: input.dateRange,
        description: input.description,
        verificationState: input.verificationState,
        evidence: input.evidence,
        revision: 1,
      })
      .returning();

    return toCareerEntry(row);
  }

  async updateCareerEntry(
    ownerId: string,
    id: string,
    patch: Partial<CreateCareerEntry>
  ): Promise<CareerEntry> {
    const [updated] = await this.db
      .update(careerEntries)
      .set({
        ...patch,
        revision: sql`${careerEntries.revision} + 1`,
        updatedAt: new Date(),
      })
      .where(and(eq(careerEntries.id, id), eq(careerEntries.ownerId, ownerId)))
      .returning();

    if (!updated) throw new NotFoundError("Career entry not found.");
    return toCareerEntry(updated);
  }

  async deleteCareerEntry(ownerId: string, id: string): Promise<void> {
    const deleted = await this.db
      .delete(careerEntries)
      .where(and(eq(careerEntries.id, id), eq(careerEntries.ownerId, ownerId)))
      .returning({ id: careerEntries.id });

    if (deleted.length === 0) throw new NotFoundError("Career entry not found.");
  }

  // --- Resumes & Immutable Versions ---

  async listResumes(ownerId: string): Promise<Resume[]> {
    const rows = await this.db
      .select()
      .from(resumes)
      .where(eq(resumes.ownerId, ownerId))
      .orderBy(desc(resumes.updatedAt));

    return Promise.all(rows.map((r) => this.attachVersions(r)));
  }

  async getResume(ownerId: string, id: string): Promise<Resume> {
    const [row] = await this.db
      .select()
      .from(resumes)
      .where(and(eq(resumes.id, id), eq(resumes.ownerId, ownerId)));

    if (!row) throw new NotFoundError("Resume not found.");
    return this.attachVersions(row);
  }

  async createResume(ownerId: string, input: CreateResume): Promise<Resume> {
    const id = crypto.randomUUID();
    const latex = input.latexSource || buildStarterLatex(input.title);

    await this.db.transaction(async (tx) => {
      await tx.insert(resumes).values({
        id,
        ownerId,
        title: input.title,
        targetRole: input.targetRole,
        revision: 1,
        sourceMode: input.sourceMode,
        sections: input.sections,
        latexSource: latex,
      });

      await tx.insert(resumeVersions).values({
        id: crypto.randomUUID(),
        resumeId: id,
        ownerId,
        version: 1,
        mode: input.sourceMode,
        title: input.title,
        sections: input.sections,
        latexSource: latex,
        note: "Initial version",
      });
    });

    return this.getResume(ownerId, id);
  }

  async updateResume(
    ownerId: string,
    id: string,
    input: UpdateResume
  ): Promise<Resume> {
    return this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(resumes)
        .where(and(eq(resumes.id, id), eq(resumes.ownerId, ownerId)));

      if (!existing) throw new NotFoundError("Resume not found.");

      const nextTitle = input.title ?? existing.title;
      const nextRole = input.targetRole ?? existing.targetRole;
      const nextMode = input.sourceMode ?? existing.sourceMode;
      const nextSections = input.sections ?? existing.sections;
      const nextLatex = input.latexSource ?? existing.latexSource;
      const nextRevision = input.expectedRevision + 1;

      // Atomic optimistic concurrency check in SQL WHERE clause
      const [updated] = await tx
        .update(resumes)
        .set({
          title: nextTitle,
          targetRole: nextRole,
          sourceMode: nextMode,
          sections: nextSections,
          latexSource: nextLatex,
          revision: nextRevision,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(resumes.id, id),
            eq(resumes.ownerId, ownerId),
            eq(resumes.revision, input.expectedRevision)
          )
        )
        .returning();

      if (!updated) {
        throw new ConflictError(
          `Revision conflict: expected ${input.expectedRevision}, current is ${existing.revision}.`
        );
      }

      await tx.insert(resumeVersions).values({
        id: crypto.randomUUID(),
        resumeId: id,
        ownerId,
        version: nextRevision,
        mode: nextMode,
        title: nextTitle,
        sections: nextSections,
        latexSource: nextLatex,
        note: `Saved revision ${nextRevision}`,
      });

      return this.attachVersions(updated, tx);
    });
  }

  async restoreResumeVersion(
    ownerId: string,
    id: string,
    versionNumber: number
  ): Promise<Resume> {
    return this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(resumes)
        .where(and(eq(resumes.id, id), eq(resumes.ownerId, ownerId)));

      if (!existing) throw new NotFoundError("Resume not found.");

      const [target] = await tx
        .select()
        .from(resumeVersions)
        .where(
          and(
            eq(resumeVersions.resumeId, id),
            eq(resumeVersions.ownerId, ownerId),
            eq(resumeVersions.version, versionNumber)
          )
        );

      if (!target) throw new NotFoundError(`Version ${versionNumber} not found.`);

      const nextRevision = existing.revision + 1;
      const [updated] = await tx
        .update(resumes)
        .set({
          title: target.title,
          sourceMode: target.mode,
          sections: target.sections,
          latexSource: target.latexSource,
          revision: nextRevision,
          updatedAt: new Date(),
        })
        .where(and(eq(resumes.id, id), eq(resumes.ownerId, ownerId)))
        .returning();

      await tx.insert(resumeVersions).values({
        id: crypto.randomUUID(),
        resumeId: id,
        ownerId,
        version: nextRevision,
        mode: target.mode,
        title: target.title,
        sections: target.sections,
        latexSource: target.latexSource,
        note: `Restored from v${versionNumber}`,
      });

      return this.attachVersions(updated, tx);
    });
  }

  async deleteResume(ownerId: string, id: string): Promise<void> {
    const deleted = await this.db
      .delete(resumes)
      .where(and(eq(resumes.id, id), eq(resumes.ownerId, ownerId)))
      .returning({ id: resumes.id });

    if (deleted.length === 0) throw new NotFoundError("Resume not found.");
  }

  // --- AI BYOK Vault ---

  async listAiConnections(ownerId: string): Promise<AiConnectionView[]> {
    const rows = await this.db
      .select()
      .from(aiConnections)
      .where(
        and(
          eq(aiConnections.ownerId, ownerId),
          sql`${aiConnections.status} != 'revoked'`
        )
      )
      .orderBy(desc(aiConnections.updatedAt));

    return rows.map(toConnectionView);
  }

  async saveAiConnection(
    ownerId: string,
    input: SaveAiConnection
  ): Promise<AiConnectionView> {
    const id = crypto.randomUUID();
    const aad = `${ownerId}:${id}:${input.provider}`;
    const encrypted = encryptSecret(input.apiKey, this.encryptionKey, "v1", aad);

    const [row] = await this.db
      .insert(aiConnections)
      .values({
        id,
        ownerId,
        provider: input.provider,
        label: input.label,
        maskedKey: maskApiKey(input.apiKey),
        defaultModel: input.defaultModel,
        status: "saved",
        keyId: encrypted.keyId,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        ciphertext: encrypted.ciphertext,
      })
      .returning();

    return toConnectionView(row);
  }

  async getDecryptedAiKey(
    ownerId: string,
    id: string
  ): Promise<{ provider: ProviderId; key: string; model: string }> {
    const [conn] = await this.db
      .select()
      .from(aiConnections)
      .where(and(eq(aiConnections.id, id), eq(aiConnections.ownerId, ownerId)));

    if (
      !conn ||
      conn.status === "revoked" ||
      !conn.keyId ||
      !conn.iv ||
      !conn.authTag ||
      !conn.ciphertext
    ) {
      throw new NotFoundError("Active AI connection not found.");
    }

    const aad = `${ownerId}:${conn.id}:${conn.provider}`;
    return {
      provider: conn.provider as ProviderId,
      key: decryptSecret(
        {
          keyId: conn.keyId,
          iv: conn.iv,
          authTag: conn.authTag,
          ciphertext: conn.ciphertext,
        },
        this.encryptionKey,
        aad
      ),
      model: conn.defaultModel,
    };
  }

  async markAiConnectionVerified(
    ownerId: string,
    id: string
  ): Promise<AiConnectionView> {
    const [updated] = await this.db
      .update(aiConnections)
      .set({ status: "verified", updatedAt: new Date() })
      .where(and(eq(aiConnections.id, id), eq(aiConnections.ownerId, ownerId)))
      .returning();

    if (!updated) throw new NotFoundError("AI connection not found.");
    return toConnectionView(updated);
  }

  async revokeAiConnection(ownerId: string, id: string): Promise<void> {
    const [updated] = await this.db
      .update(aiConnections)
      .set({
        status: "revoked",
        keyId: null,
        iv: null,
        authTag: null,
        ciphertext: null,
        updatedAt: new Date(),
      })
      .where(and(eq(aiConnections.id, id), eq(aiConnections.ownerId, ownerId)))
      .returning({ id: aiConnections.id });

    if (!updated) throw new NotFoundError("AI connection not found.");
  }

  // --- Durable Job Queue (SKIP LOCKED + Fencing Tokens) ---

  async enqueueJob(
    ownerId: string,
    type: JobType,
    payload: Record<string, unknown>,
    idempotencyKey: string,
    maxAttempts = 3
  ): Promise<Job> {
    const id = crypto.randomUUID();
    await this.db
      .insert(jobs)
      .values({
        id,
        ownerId,
        type,
        status: "queued",
        substate: "queued",
        payload,
        result: null,
        error: null,
        fencingToken: 0,
        attempt: 0,
        maxAttempts,
        idempotencyKey,
      })
      .onConflictDoNothing({
        target: [jobs.ownerId, jobs.idempotencyKey],
      });

    const [row] = await this.db
      .select()
      .from(jobs)
      .where(and(eq(jobs.ownerId, ownerId), eq(jobs.idempotencyKey, idempotencyKey)));

    return toJob(row);
  }

  async listJobs(ownerId: string): Promise<Job[]> {
    const rows = await this.db
      .select()
      .from(jobs)
      .where(eq(jobs.ownerId, ownerId))
      .orderBy(desc(jobs.createdAt));

    return rows.map(toJob);
  }

  async getJob(ownerId: string, id: string): Promise<Job> {
    const [row] = await this.db
      .select()
      .from(jobs)
      .where(and(eq(jobs.id, id), eq(jobs.ownerId, ownerId)));

    if (!row) throw new NotFoundError("Job not found.");
    return toJob(row);
  }

  /**
   * Atomically claims the next eligible job (or one with an expired lease).
   * Increments `fencingToken` so any previous stalled worker is fenced out.
   */
  async claimNextJob(leaseSeconds = 30): Promise<Job | null> {
    return this.db.transaction(async (tx) => {
      const candidateRes = await tx.execute(sql`
        SELECT id FROM jobs
        WHERE (
          (status IN ('queued', 'retry_wait') AND run_after <= NOW())
          OR (status = 'running' AND lease_expires_at < NOW())
        )
        ORDER BY created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      `);

      const rows = Array.isArray(candidateRes)
        ? candidateRes
        : ((candidateRes as unknown as { rows: { id?: string }[] }).rows ?? []);
      const first = rows[0] as { id?: string } | undefined;
      if (!first?.id) return null;

      const leaseUntil = new Date(Date.now() + leaseSeconds * 1000);
      const [claimed] = await tx
        .update(jobs)
        .set({
          status: "running",
          fencingToken: sql`${jobs.fencingToken} + 1`,
          attempt: sql`${jobs.attempt} + 1`,
          leaseExpiresAt: leaseUntil,
          updatedAt: new Date(),
        })
        .where(eq(jobs.id, first.id))
        .returning();

      return claimed ? toJob(claimed) : null;
    });
  }

  async heartbeatJob(
    jobId: string,
    fencingToken: number,
    substate?: string,
    leaseSeconds = 30
  ): Promise<void> {
    const leaseUntil = new Date(Date.now() + leaseSeconds * 1000);
    const [updated] = await this.db
      .update(jobs)
      .set({
        leaseExpiresAt: leaseUntil,
        ...(substate ? { substate } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(jobs.id, jobId),
          eq(jobs.fencingToken, fencingToken),
          eq(jobs.status, "running")
        )
      )
      .returning({ id: jobs.id });

    if (!updated) {
      throw new FencingError("Stale fencing token or job no longer running.");
    }
  }

  async completeJob(
    jobId: string,
    fencingToken: number,
    status: "needs_review" | "succeeded",
    substate: string,
    result: Record<string, unknown>
  ): Promise<Job> {
    const [updated] = await this.db
      .update(jobs)
      .set({
        status,
        substate,
        result,
        error: null,
        leaseExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(jobs.id, jobId),
          eq(jobs.fencingToken, fencingToken),
          eq(jobs.status, "running")
        )
      )
      .returning();

    if (!updated) {
      throw new FencingError("Stale fencing token or job already cancelled/reclaimed.");
    }
    return toJob(updated);
  }

  async failJob(
    jobId: string,
    fencingToken: number,
    errorMessage: string,
    transient = true
  ): Promise<Job> {
    return this.db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(jobs)
        .where(and(eq(jobs.id, jobId), eq(jobs.fencingToken, fencingToken)));

      if (!current || current.status !== "running") {
        throw new FencingError("Stale fencing token or job not running.");
      }

      const canRetry = transient && current.attempt < current.maxAttempts;
      // Exponential backoff with jitter (2^attempt seconds + up to 500ms)
      const backoffMs =
        Math.pow(2, current.attempt) * 1000 + Math.floor(Math.random() * 500);

      const [updated] = await tx
        .update(jobs)
        .set({
          status: canRetry ? "retry_wait" : "failed",
          substate: canRetry ? "retry_wait" : "failed",
          error: errorMessage,
          leaseExpiresAt: null,
          runAfter: canRetry ? new Date(Date.now() + backoffMs) : current.runAfter,
          updatedAt: new Date(),
        })
        .where(and(eq(jobs.id, jobId), eq(jobs.fencingToken, fencingToken)))
        .returning();

      return toJob(updated);
    });
  }

  async cancelJob(ownerId: string, id: string): Promise<Job> {
    const [updated] = await this.db
      .update(jobs)
      .set({
        status: "cancelled",
        substate: "cancelled",
        leaseExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(jobs.id, id),
          eq(jobs.ownerId, ownerId),
          sql`${jobs.status} IN ('queued', 'running', 'retry_wait', 'needs_review')`
        )
      )
      .returning();

    if (!updated) throw new NotFoundError("Cancellable job not found.");
    return toJob(updated);
  }

  // --- Immutable Application Snapshots ---

  async listApplicationSnapshots(ownerId: string): Promise<ApplicationSnapshot[]> {
    const rows = await this.db
      .select()
      .from(applicationSnapshots)
      .where(eq(applicationSnapshots.ownerId, ownerId))
      .orderBy(desc(applicationSnapshots.createdAt));

    return rows.map((r) => ({
      id: r.id,
      ownerId: r.ownerId,
      resumeId: r.resumeId,
      resumeVersion: r.resumeVersion,
      company: r.company,
      roleTitle: r.roleTitle,
      jdText: r.jdText,
      resumeSnapshot: r.resumeSnapshot,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async createApplicationSnapshot(
    ownerId: string,
    input: CreateApplicationSnapshot
  ): Promise<ApplicationSnapshot> {
    const resume = await this.getResume(ownerId, input.resumeId);
    const latestVersion = resume.versions[0];
    if (!latestVersion) {
      throw new NotFoundError("Resume has no saved version to snapshot.");
    }

    const id = crypto.randomUUID();
    const [row] = await this.db
      .insert(applicationSnapshots)
      .values({
        id,
        ownerId,
        resumeId: resume.id,
        resumeVersion: latestVersion.version,
        company: input.company,
        roleTitle: input.roleTitle,
        jdText: input.jdText,
        resumeSnapshot: structuredClone(latestVersion),
      })
      .returning();

    return {
      id: row.id,
      ownerId: row.ownerId,
      resumeId: row.resumeId,
      resumeVersion: row.resumeVersion,
      company: row.company,
      roleTitle: row.roleTitle,
      jdText: row.jdText,
      resumeSnapshot: row.resumeSnapshot,
      createdAt: row.createdAt.toISOString(),
    };
  }

  // --- Demo Seed ---

  async seedDemoIfEmpty(ownerId = "demo-user"): Promise<void> {
    const existing = await this.listResumes(ownerId);
    if (existing.length > 0) return;

    const proj = await this.createCareerEntry(ownerId, {
      type: "project",
      title: "HyperCache — Distributed LRU Engine",
      organization: "Open Source",
      dateRange: "2026",
      description:
        "Built a thread-safe in-memory LRU cache in Go with sharded mutexes, TTL eviction, and benchmarked 140k ops/sec locally.",
      verificationState: "source_supported",
      evidence: [
        {
          id: "ev-1",
          kind: "github_sha",
          label: "pkg/cache/lru.go#L32-85",
          commitSha: "a1b2c3d",
          path: "pkg/cache/lru.go",
          lineRange: "32-85",
        },
      ],
    });

    await this.createCareerEntry(ownerId, {
      type: "experience",
      title: "Backend Engineering Intern",
      organization: "Acme Cloud Systems",
      dateRange: "May 2026 – Aug 2026",
      description:
        "Implemented Fastify webhook ingestion endpoints with Zod validation and PostgreSQL row-level security policies.",
      verificationState: "user_attested",
      evidence: [],
    });

    await this.createCareerEntry(ownerId, {
      type: "education",
      title: "B.Tech in Computer Science",
      organization: "State Institute of Technology",
      dateRange: "2023 – 2027",
      description:
        "Relevant coursework: Operating Systems, Distributed Systems, Database Internals.",
      verificationState: "user_attested",
      evidence: [],
    });

    await this.createResume(ownerId, {
      title: "Backend Systems — 2026",
      targetRole: "Backend Engineer",
      sourceMode: "visual",
      sections: [
        {
          id: "sec-summary",
          heading: "Summary",
          content:
            "Computer Science undergrad focused on backend services, PostgreSQL data modeling, and verifiable systems engineering.",
          locked: false,
        },
        {
          id: "sec-exp",
          heading: "Experience",
          content:
            "Backend Engineering Intern @ Acme Cloud Systems (May 2026 – Aug 2026)\n• Implemented Fastify webhook endpoints with Zod validation and PostgreSQL RLS.",
          locked: false,
        },
        {
          id: "sec-proj",
          heading: "Projects",
          content:
            "HyperCache — Distributed LRU Engine\n• Thread-safe in-memory LRU cache with sharded locks and TTL eviction (140k ops/sec local benchmark).",
          locked: true,
          sourceEntryId: proj.id,
        },
      ],
      latexSource: buildStarterLatex("Backend Systems — 2026"),
    });
  }

  // --- Helpers ---

  private async attachVersions(
    row: typeof resumes.$inferSelect,
    executor: Pick<CaviteDb, "select"> = this.db
  ): Promise<Resume> {
    const versionRows = await executor
      .select()
      .from(resumeVersions)
      .where(eq(resumeVersions.resumeId, row.id))
      .orderBy(desc(resumeVersions.version));

    return {
      id: row.id,
      ownerId: row.ownerId,
      title: row.title,
      targetRole: row.targetRole,
      revision: row.revision,
      sourceMode: row.sourceMode as "visual" | "latex",
      sections: row.sections,
      latexSource: row.latexSource,
      versions: versionRows.map(toResumeVersion),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

function toCareerEntry(row: typeof careerEntries.$inferSelect): CareerEntry {
  return {
    id: row.id,
    ownerId: row.ownerId,
    type: row.type as CareerEntry["type"],
    title: row.title,
    organization: row.organization,
    dateRange: row.dateRange,
    description: row.description,
    verificationState: row.verificationState as CareerEntry["verificationState"],
    evidence: row.evidence,
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toResumeVersion(row: typeof resumeVersions.$inferSelect): ResumeVersion {
  return {
    version: row.version,
    mode: row.mode as "visual" | "latex",
    title: row.title,
    sections: row.sections,
    latexSource: row.latexSource,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
  };
}

function toConnectionView(row: typeof aiConnections.$inferSelect): AiConnectionView {
  return {
    id: row.id,
    provider: row.provider as ProviderId,
    label: row.label,
    maskedKey: row.maskedKey,
    defaultModel: row.defaultModel,
    status: row.status as AiConnectionView["status"],
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toJob(row: typeof jobs.$inferSelect): Job {
  return {
    id: row.id,
    ownerId: row.ownerId,
    type: row.type as JobType,
    status: row.status as JobStatus,
    substate: row.substate,
    payload: row.payload,
    result: row.result ?? null,
    error: row.error ?? null,
    fencingToken: row.fencingToken,
    attempt: row.attempt,
    maxAttempts: row.maxAttempts,
    idempotencyKey: row.idempotencyKey,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function buildStarterLatex(title: string): string {
  return `\\documentclass[11pt,a4paper]{article}
\\usepackage[margin=0.75in]{geometry}
\\usepackage{enumitem}
\\begin{document}

\\section*{${title.replace(/[&%$#_{}]/g, "")}}

\\subsection*{Summary}
Computer Science undergrad focused on backend services and verifiable systems engineering.

\\subsection*{Experience}
\\textbf{Backend Engineering Intern} --- Acme Cloud Systems \\hfill May 2026 -- Aug 2026
\\begin{itemize}[leftmargin=*]
  \\item Implemented Fastify API endpoints with Zod validation and PostgreSQL RLS.
\\end{itemize}

\\subsection*{Projects}
\\textbf{HyperCache} --- Distributed LRU Engine
\\begin{itemize}[leftmargin=*]
  \\item Built thread-safe sharded LRU cache with TTL eviction.
\\end{itemize}

\\end{document}
`;
}
