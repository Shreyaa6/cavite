# Cavite — Build Progress & Architecture Notes

A living log of what we've built, why each engineering decision was made (for interview prep), and what's next.

---

## Current Status: All 5 Phases Complete (MVP End-to-End Ready)

### Verification Snapshot
- `pnpm build` — Passing across all 6 workspace packages
- `pnpm typecheck` — Passing across all 6 workspace packages
- `pnpm test` — All unit & integration tests passing across `contracts`, `ai`, `db`, `worker`, `api`

---

## Recently Added — Phase 5: Multi-Provider, Application Snapshots, Auth/RLS & Containers
- **Multi-Provider BYOK (`packages/ai/src/providers.ts`):** Unified `PROVIDER_CATALOG` & `probeProviderConnection` supporting **Groq**, **OpenAI**, **Anthropic**, and **Google Gemini** with capability metadata and zero silent fallback.
- **Immutable Application Snapshots (`packages/db`, `apps/api`, `apps/web`):** `application_snapshots` table + `GET/POST /v1/applications` + **Freeze Snapshot** button & **Applications** tab. Freezing an application locks the exact resume version so later edits never rewrite past applications.
- **Supabase Auth & RLS (`apps/api/src/auth.ts`, `packages/db/migrations/0001_rls.sql`):** Asymmetric JWKS JWT verification via `jose` when `SUPABASE_JWT_ISSUER` is configured + Row-Level Security policies for all 6 tables.
- **Deployment Containers:** Added `Dockerfile.api` and `Dockerfile.worker` (unprivileged `node` user with TeX Live + `poppler-utils`).

---

## Previously Completed — Phase 4: Text-PDF Import & LaTeX/Poppler Export
- **Contracts (`packages/contracts`):** `StartPdfImportRequestSchema`, `PdfImportCandidateSchema`, `PdfImportResultSchema`, `LatexExportResultSchema`.
- **Text-PDF Import Agent (`packages/ai/src/pdfImport.ts`):**
  - Validates `%PDF-` magic bytes and 5 MB limit.
  - Extracts text via Poppler `pdftotext` (with pure-JS literal text fallback), detects scanned/image-only PDFs (`unsupported_scanned` without OCR), and proposes structured entries with page provenance and duplicate flags.
- **LaTeX & Poppler Engine (`packages/ai/src/latex.ts`):**
  - `generateStandaloneLatex` — emits clean, self-contained `.tex` from visual sections with special-character escaping.
  - `compileAndCheckLatex` — runs `latexmk -pdf -no-shell-escape` in a per-job temporary directory + Poppler `pdftotext`/`pdfinfo` checks (gracefully returning standalone `.tex` if TeX Live is not installed locally).
- **API & Worker (`apps/api`, `apps/worker`):** Added `POST /v1/imports/pdf`, `POST /v1/resumes/:id/export`, and `pdf_import` / `latex_compile` worker handlers.
- **Frontend (`apps/web`):** Added `PdfImportPanel` on **Your resumes** home and **Export .tex / PDF** with Poppler diagnostics in the Resume Editor.

---

## Previously Completed — Phase 3: GitHub Repo Intelligence Agent
- **Contracts (`packages/contracts`):** `StartRepoAnalyzeRequestSchema`, `RepoCoverageSchema`, `RepoClaimSchema`, `RepoAnalyzeResultSchema`.
- **SHA-Pinned Agent (`packages/ai/src/repo.ts`):**
  1. `resolving_sha` — Resolves branch/ref once to an immutable commit SHA.
  2. `discovering_tree` — Filters out binaries, `node_modules`/build dirs, and likely secret files (`.env`, `.pem`, `.key`, `credentials`), ranking manifests/schemas/tests/source above READMEs, and reporting truncation/coverage.
  3. `analyzing_modules` — Fetches pinned files at `commitSha` and extracts structured claims (via Groq BYOK or deterministic code scanner).
  4. `verifying_citations` — Server-side verifier checks every `{ commitSha, path, startLine, endLine }` against actual fetched line counts and requires explicit authorship confirmation.
- **API & Worker (`apps/api`, `apps/worker`):** Added `POST /v1/projects/analyze` and `repo_analyze` worker handler.
- **Frontend (`apps/web`):** Added `RepoScannerPanel` inside the **Projects** tab with live job polling, coverage report, citation badges, and **Confirm & Save to Library**.

---

## Previously Completed — Phase 2: JD Tailoring Agent
- **Contracts (`packages/contracts`):** `JdRequirementSchema`, `JdMatchItemSchema`, `TailorSuggestionSchema`, `JdTailorResultSchema`, `StartTailorRequestSchema`.
- **Multi-Stage Agent (`packages/ai/src/tailor.ts`):**
  1. `parseJobDescription`: Extracts structured `required` / `preferred` / `responsibility` items.
  2. `mapEvidenceToRequirements`: Maps each requirement against reviewed Career Library entries and surfaces honest `gap`s.
  3. **Scoped Diff Generator + Anti-Hallucination Guard:** Generates `before`/`after` suggestions **only for unlocked sections**, enforces Zod schema validation, and turns missing metrics into explicit `questions`. Supports both **Groq BYOK** and a **deterministic local heuristic mode**.
- **API & Worker (`apps/api`, `apps/worker`):** Added `POST /v1/resumes/:id/tailor` (idempotent job enqueue + async worker execution) and `createWorkerHandlers(store)`.
- **Frontend (`apps/web`):** Added the **Tailor to JD** panel inside the Resume Editor with JD input, Groq BYOK selector, live job status polling, requirement coverage badges, and side-by-side Before/After diff review with **Accept Change**.

---

## What's Built So Far

### 1. Shared Contracts (`packages/contracts`)
- **File:** `packages/contracts/src/index.ts`
- **Purpose:** Single source of truth for runtime Zod validation and TypeScript types shared across `apps/web`, `apps/api`, `packages/db`, and `apps/worker`.
- **Schemas:** `CareerEntrySchema`, `ResumeSchema`, `ResumeVersionSchema`, `AiConnectionViewSchema`, `JobTypeSchema` (`jd_tailor | repo_analyze | pdf_import | latex_compile`), `JobStatusSchema`, `JobSchema`.

### 2. AI & BYOK Security Vault (`packages/ai`)
- **Files:** `packages/ai/src/vault.ts`, `packages/ai/src/groq.ts`
- **Purpose:**
  - Encrypts user-supplied AI API keys with **AES-256-GCM**, fresh 12-byte random IVs, and **Additional Authenticated Data (AAD)** binding `ownerId:connectionId:provider`.
  - Fails closed if the 32-byte master key is missing (no plaintext fallback).
  - Masks keys on read (`gsk_••••abcd`) and runs explicit user-consented connection probes against Groq.

### 3. Database & Durable Job Queue (`packages/db`)
- **Files:** `packages/db/src/schema.ts`, `packages/db/src/client.ts`, `packages/db/src/store.ts`
- **Tables:** `career_entries`, `resumes`, `resume_versions`, `ai_connections`, `jobs`.
- **Dual-Mode Postgres:** Uses `DATABASE_URL` (PostgreSQL / Supabase) when configured, or embedded **PGlite** (`memory://` or local dir) for **$0 local dev and testing**.
- **Key Invariants:**
  - **Optimistic Concurrency:** `updateResume` checks `WHERE id = $1 AND owner_id = $2 AND revision = $3`, throwing `409 Conflict` on stale edits instead of silently overwriting.
  - **Immutable History:** Every save/restore appends a new row to `resume_versions`. Restoring an older version creates a new revision rather than rewriting history.
  - **Durable Queue (`SKIP LOCKED` + Fencing):** `claimNextJob` atomically claims eligible/expired jobs using `FOR UPDATE SKIP LOCKED` and increments `fencing_token`. Stale workers are rejected by `WHERE fencing_token = $1`.

### 4. API Server (`apps/api`)
- **File:** `apps/api/src/app.ts`
- **Endpoints:**
  - `GET /health`
  - `GET/POST/PATCH/DELETE /v1/career`
  - `GET/POST/PATCH/DELETE /v1/resumes` + `POST /v1/resumes/:id/restore`
  - `GET /v1/ai/models`, `GET/POST/DELETE /v1/ai/connections`, `POST /v1/ai/connections/:id/probe`
  - `GET/POST /v1/jobs`, `POST /v1/jobs/:id/cancel`

### 5. Background Worker (`apps/worker`)
- **File:** `apps/worker/src/index.ts`
- **Purpose:** Polls `jobs` table, maintains lease heartbeats every `leaseSeconds / 3`, dispatches handlers by `JobType`, checkpoints substates, and retries transient errors with exponential backoff + jitter.

### 6. Frontend (`apps/web`)
- **Files:** `apps/web/src/LandingPage.tsx`, `apps/web/src/App.tsx`, `apps/web/src/api.ts`
- **Features:**
  - `/` — Editorial landing page (`curatemycv by cavite.in`) with floating pill header, custom hero box & 6 full-bleed suite tiles, proof bento, and stack showcase.
  - `/app` — Workspace with *Your resumes* home, *Career library*, *Projects*, split-pane *Visual/LaTeX* editor (with section locks and version restore), and *AI settings (BYOK)*.

---

## Interview Defensibility Cheat Sheet

| Question | Answer |
| :--- | :--- |
| **Why `FOR UPDATE SKIP LOCKED`?** | Multiple workers can poll the `jobs` table concurrently without lock contention or double-claiming the same job. |
| **How do you stop zombie workers?** | Each claim increments a monotonic `fencingToken`. Heartbeats and completions require `WHERE fencing_token = current`, so a stalled worker whose lease expired cannot overwrite a newer worker's state. |
| **How do you handle concurrent tab edits?** | Optimistic concurrency via `expectedRevision` in the SQL `WHERE` clause—stale saves fail with `409 Conflict`. |
| **Why AAD in AES-256-GCM?** | Binding `ownerId:connectionId:provider` as authenticated data prevents ciphertext from being swapped across users or providers. |
| **Why shared Zod contracts?** | Guarantees runtime validation in Fastify and compile-time types across frontend, DB, and worker stay identical. |

---

## Upcoming Phases
- [x] **Phase 2:** JD Tailoring Agent (Groq BYOK multi-step pipeline + side-by-side diff review UI)
- [x] **Phase 3:** GitHub Repo Intelligence Agent (SHA-pinned tree discovery, secret filtering, `path:line` verifier)
- [x] **Phase 4:** Text-PDF Import Agent & Isolated `latexmk` + Poppler Export
- [x] **Phase 5:** Multi-Provider Adapters, Application Snapshots, Supabase Auth & Deployment
