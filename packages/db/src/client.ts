import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { drizzle as drizzlePostgres, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";

export type CaviteDb = PostgresJsDatabase<typeof schema>;

export interface DbHandle {
  db: CaviteDb;
  executeSql: (query: string) => Promise<void>;
  close: () => Promise<void>;
}

const INIT_DDL = `
CREATE TABLE IF NOT EXISTS career_entries (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  organization TEXT NOT NULL DEFAULT '',
  date_range TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  verification_state TEXT NOT NULL DEFAULT 'user_attested',
  evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS resumes (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  target_role TEXT NOT NULL DEFAULT '',
  revision INTEGER NOT NULL DEFAULT 1,
  source_mode TEXT NOT NULL DEFAULT 'visual',
  sections JSONB NOT NULL DEFAULT '[]'::jsonb,
  latex_source TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS resume_versions (
  id TEXT PRIMARY KEY,
  resume_id TEXT NOT NULL REFERENCES resumes(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  mode TEXT NOT NULL,
  title TEXT NOT NULL,
  sections JSONB NOT NULL DEFAULT '[]'::jsonb,
  latex_source TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS resume_versions_resume_ver_idx ON resume_versions(resume_id, version);

CREATE TABLE IF NOT EXISTS ai_connections (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  label TEXT NOT NULL,
  masked_key TEXT NOT NULL,
  default_model TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'saved',
  key_id TEXT,
  iv TEXT,
  auth_tag TEXT,
  ciphertext TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  substate TEXT NOT NULL DEFAULT 'queued',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  result JSONB,
  error TEXT,
  fencing_token INTEGER NOT NULL DEFAULT 0,
  lease_expires_at TIMESTAMPTZ,
  run_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  attempt INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS jobs_owner_idempotency_idx ON jobs(owner_id, idempotency_key);

CREATE TABLE IF NOT EXISTS application_snapshots (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  resume_id TEXT NOT NULL,
  resume_version INTEGER NOT NULL,
  company TEXT NOT NULL,
  role_title TEXT NOT NULL,
  jd_text TEXT NOT NULL DEFAULT '',
  resume_snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

/**
 * Connects to PostgreSQL via DATABASE_URL when configured, or falls back to
 * embedded PGlite for zero-cost local development and automated tests.
 */
export async function createDbHandle(options?: {
  databaseUrl?: string;
  pgliteDir?: string;
}): Promise<DbHandle> {
  const databaseUrl = options?.databaseUrl ?? process.env.DATABASE_URL;

  if (databaseUrl) {
    const client = postgres(databaseUrl);
    const db = drizzlePostgres(client, { schema });
    await client.unsafe(INIT_DDL);
    return {
      db,
      executeSql: async (q: string) => {
        await client.unsafe(q);
      },
      close: async () => {
        await client.end();
      },
    };
  }

  const pglite = new PGlite(options?.pgliteDir ?? "memory://");
  await pglite.exec(INIT_DDL);
  const db = drizzlePglite(pglite, { schema }) as unknown as CaviteDb;

  return {
    db,
    executeSql: async (q: string) => {
      await pglite.exec(q);
    },
    close: async () => {
      await pglite.close();
    },
  };
}
