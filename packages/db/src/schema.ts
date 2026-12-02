import {
  pgTable,
  text,
  integer,
  jsonb,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { EvidenceRef, ResumeSection, ResumeVersion } from "@cavite/contracts";

/**
 * Durable career facts owned by a candidate.
 * Revisions increment on edit so historical resume snapshots remain traceable.
 */
export const careerEntries = pgTable("career_entries", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  type: text("type").notNull(), // experience | education | project | achievement
  title: text("title").notNull(),
  organization: text("organization").notNull().default(""),
  dateRange: text("date_range").notNull().default(""),
  description: text("description").notNull(),
  verificationState: text("verification_state").notNull().default("user_attested"),
  evidence: jsonb("evidence").$type<EvidenceRef[]>().notNull().default([]),
  revision: integer("revision").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Mutable resume head pointing to the latest draft revision.
 * Every save validates `expectedRevision` to prevent silent lost updates (409 Conflict).
 */
export const resumes = pgTable("resumes", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  title: text("title").notNull(),
  targetRole: text("target_role").notNull().default(""),
  revision: integer("revision").notNull().default(1),
  sourceMode: text("source_mode").notNull().default("visual"), // visual | latex
  sections: jsonb("sections").$type<ResumeSection[]>().notNull().default([]),
  latexSource: text("latex_source").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Immutable snapshots of every saved or restored resume revision.
 * Restoring an older version creates a new revision rather than rewriting history.
 */
export const resumeVersions = pgTable(
  "resume_versions",
  {
    id: text("id").primaryKey(),
    resumeId: text("resume_id")
      .notNull()
      .references(() => resumes.id, { onDelete: "cascade" }),
    ownerId: text("owner_id").notNull(),
    version: integer("version").notNull(),
    mode: text("mode").notNull(),
    title: text("title").notNull(),
    sections: jsonb("sections").$type<ResumeSection[]>().notNull().default([]),
    latexSource: text("latex_source").notNull().default(""),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("resume_versions_resume_ver_idx").on(t.resumeId, t.version)]
);

/**
 * Owner-scoped AES-256-GCM encrypted BYOK credentials.
 * Ciphertext and IV are stored server-side; reads only return masked suffixes.
 */
export const aiConnections = pgTable("ai_connections", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  provider: text("provider").notNull(), // groq | ...
  label: text("label").notNull(),
  maskedKey: text("masked_key").notNull(),
  defaultModel: text("default_model").notNull(),
  status: text("status").notNull().default("saved"), // saved | verified | revoked
  keyId: text("key_id"),
  iv: text("iv"),
  authTag: text("auth_tag"),
  ciphertext: text("ciphertext"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * PostgreSQL-backed durable job queue.
 * Uses FOR UPDATE SKIP LOCKED for atomic claims and a monotonic `fencingToken`
 * so a stalled worker whose lease expired cannot overwrite a newer worker's state.
 */
export const jobs = pgTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    type: text("type").notNull(), // jd_tailor | repo_analyze | pdf_import | latex_compile
    status: text("status").notNull().default("queued"),
    substate: text("substate").notNull().default("queued"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    result: jsonb("result").$type<Record<string, unknown> | null>(),
    error: text("error"),
    fencingToken: integer("fencing_token").notNull().default(0),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    runAfter: timestamp("run_after", { withTimezone: true }).notNull().defaultNow(),
    attempt: integer("attempt").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("jobs_owner_idempotency_idx").on(t.ownerId, t.idempotencyKey)]
);

/**
 * Frozen application snapshots.
 * Captures the exact resume version, JD, and role metadata used for a job application
 * so later edits to the Career Library or Resume never rewrite past applications.
 */
export const applicationSnapshots = pgTable("application_snapshots", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  resumeId: text("resume_id").notNull(),
  resumeVersion: integer("resume_version").notNull(),
  company: text("company").notNull(),
  roleTitle: text("role_title").notNull(),
  jdText: text("jd_text").notNull().default(""),
  resumeSnapshot: jsonb("resume_snapshot").$type<ResumeVersion>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
