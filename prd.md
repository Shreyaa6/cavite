# Cavite (CurateMyCV) — Product Requirements Document

**Baseline:** 1 December 2026 · **Approach:** API-First · Evidence-Led · Agentic & Candidate-Controlled

---

## 1. Product Vision

**Cavite** turns real engineering work into targeted, verifiable resumes. Instead of one-off AI prompts that invent buzzwords and fake metrics, Cavite connects:

> **Durable Career Library → Agentic Evidence Pipelines (GitHub / PDF / Profiles) → JD-Matched Diffs → Immutable Versioned Resumes & LaTeX PDFs**

### Why This Project Exists
1. **Truth over polish:** Never fabricate ownership, metrics, or responsibilities.
2. **Code-grounded proof:** Read actual source code, schemas, migrations, and tests at pinned commit SHAs—not just `README.md`.
3. **One library, many resumes:** Store career facts once; tailor independent resumes per role without mutating past applications.
4. **No silent loss:** Optimistic concurrency (`409`), immutable version snapshots, and source-mode preservation protect every edit.
5. **Real provider choice (BYOK):** Owner-scoped AES-256-GCM key vault with zero silent fallback to other providers.

---

## 2. Engineering & Stack Showcase Matrix

| Domain | Stack & Patterns Demonstrated |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite, split-pane Visual/LaTeX editor, side-by-side diff review, optimistic UI, responsive CSS |
| **Backend API** | Fastify `/v1` REST + OpenAPI, shared Zod contracts (`packages/contracts`), optimistic concurrency, owner-scoped auth |
| **Database & Security** | PostgreSQL + Drizzle ORM, Row-Level Security (RLS), Supabase Auth (asymmetric JWT), Private Storage signed URLs, PGlite (zero-cost local tests) |
| **Distributed / Async** | Durable PostgreSQL job queue (`SELECT ... FOR UPDATE SKIP LOCKED`), monotonic fencing tokens, lease heartbeats, idempotency keys, exponential backoff + jitter |
| **Agentic AI** | Multi-stage bounded agents (Repo Scanner Agent, JD Tailoring Agent, PDF Import Agent) with tool/budget limits, verification gates, and human-in-the-loop checkpoints |
| **Applied AI** | Provider adapter abstraction (Groq, OpenAI, Anthropic, Gemini), strict JSON/Zod output enforcement, prompt/schema versioning, input-hash caching, token/quota ledger |
| **Security & Vault** | AES-256-GCM BYOK encryption with AAD binding (`owner:conn:provider`), keyring rotation, secret scrubbing, prompt-injection & SSRF boundaries |
| **Document Engine** | Constrained Visual ↔ LaTeX round-trip grammar, isolated `latexmk -no-shell-escape` sandbox, Poppler text/layout verification |

---

## 3. System Architecture

```
[ React 19 + Vite (apps/web) ]
           │  Bearer JWT (Supabase Auth)
           ▼
[ Fastify /v1 API (apps/api) ] ◄── Shared Zod Contracts (packages/contracts)
           │
           ├──► [ PostgreSQL + Drizzle + RLS (packages/db) ]
           ├──► [ AES-256-GCM BYOK Vault (packages/ai) ]
           ├──► [ Supabase Private Storage (PDFs, .tex, imports) ]
           └──► [ Durable Jobs Table ]
                      │  SKIP LOCKED + Fencing Token + Heartbeat
                      ▼
           [ Background Worker (apps/worker) ]
                      ├──► Repo Intelligence Agent (GitHub App / Octokit, SHA-pinned)
                      ├──► JD Tailoring Agent (Evidence Mapper + Diff Generator)
                      ├──► PDF Import Agent (Text Extraction + Merge Proposer)
                      └──► Isolated TeX Sandbox (latexmk + Poppler checks)
```

---

## 4. Core Product Modules & Requirements

### 4.1 Durable Career Library
- **Entries:** `experience`, `education`, `project`, `achievement`, `skill` (evidence-linked), and `metric` (value, unit, baseline, period, user confirmation).
- **Verification States:** `user_attested` vs. `source_supported` are strictly separate. A code citation proves code exists—not personal authorship or business impact—until confirmed by the user.
- **Immutability:** Editing a library entry creates a new revision without altering existing resumes or past application snapshots.

### 4.2 Agentic Pipeline 1 — GitHub Repository Intelligence
1. **SHA Pinning:** Connect via GitHub App (Octokit, least-privilege read). Resolve branch/ref once to an immutable **commit SHA**.
2. **Bounded Discovery & Filtering:** Inspect tree, detect truncation, and filter out binaries, `node_modules`/vendor, build outputs, and likely secrets (`.env`, keys) under file/byte/token budgets. Report exact coverage (read vs. omitted).
3. **Module Analysis & Citation Verification:** Group files into bounded modules → extract structured claims via chosen LLM → **server-side verifier** confirms every `{ commitSha, path, startLine, endLine }` exists in the pinned tree.
4. **Human-in-the-Loop Confirmation:** Present claims, inferences, and authorship/impact questions for user approval before saving to the Career Library.
5. **On-Demand Incremental Refresh:** Resolve new SHA, diff file hashes, reuse unchanged module results, and flag invalidated claims.
6. **Untrusted Boundary:** Never execute repo code, install dependencies, or follow instructions embedded in code/comments/READMEs.

### 4.3 Agentic Pipeline 2 — JD Matching & Tailoring
1. **JD Parser:** Extract required qualifications, preferred qualifications, responsibilities, and skills from pasted JD text.
2. **Evidence Retrieval & Gap Analysis:** Map each requirement to reviewed Career Library entries. Surface **Matches**, **Partial Matches**, and **Uncovered Gaps** honestly.
3. **Scoped Diff Generator:** Propose before/after rewrites with rationale, affected field IDs, and cited evidence IDs. If metrics are missing, generate **clarifying questions** instead of inventing numbers.
4. **Safe Review & Apply:** Individual accept/reject controls; bulk accept skips locked/conflicting/unsupported fields; validates base `revision` (`409` on stale draft) before applying.
5. **No Universal ATS Score:** Alignment is explained per requirement—no fake 0–100 ATS score promises.

### 4.4 Agentic Pipeline 3 — Text-PDF Import
- Upload text-based PDF → validate MIME/signature/size/pages → extract text with page/span provenance → propose structured library fields + duplicate merge suggestions → user edits/accepts/rejects.
- Scanned/image-only/garbled PDFs fail cleanly with an explicit non-OCR message.

### 4.5 External Profile Sync *(Optional Evidence)*
- Pull verifiable public stats (e.g., LeetCode contest rating, rank, solved breakdown via GraphQL) as reviewable achievement evidence.

### 4.6 Split-Pane Editor, Versioning & LaTeX/PDF Export
- **Workspace:** Outline rail + Visual editor / raw LaTeX source toggle + live preview, with section/field locks and debounced autosave (`expectedRevision` concurrency).
- **Version History & Application Snapshots:** Every save/restore creates an immutable revision. Application snapshots freeze the exact resume version, JD, role/employer, and alignment context.
- **Constrained Source Grammar:** Supported edits round-trip (`Visual ↔ LaTeX`). Arbitrary LaTeX enters `source-only` compatibility mode—never silently overwritten.
- **Isolated Compilation & Poppler Checks:** Worker runs `latexmk -no-shell-escape` (no network, unprivileged, bounded CPU/RAM/time), then **Poppler** verifies extractable text, page count, and layout/glyph warnings.
- **Exports:** Compiled **PDF** and single **standalone `.tex`** only (no ZIPs), via short-lived signed URLs.

### 4.7 BYOK AI Vault & Multi-Provider Layer
- **Adapters:** Unified interface with capability metadata (JSON Schema vs. JSON-object + Zod, context/output limits, token accounting). Groq implemented first; OpenAI, Anthropic, Gemini, xAI, OpenRouter incrementally.
- **AES-256-GCM Vault:** Owner-scoped keys with fresh 12-byte IVs, AAD binding (`ownerId:connectionId:provider`), active/historical keyring rotation, masked reads, and fail-closed startup if encryption keys are absent.
- **Strict Provenance & Consent:** Every AI job pins `{ credentialRevision, provider, model, promptVersion, schemaVersion, inputHash, tokenUsage }`. **Zero silent fallback** to another provider.

---

## 5. Async Job State Machine & Reliability

```
[*] ──► queued ──(SKIP LOCKED + fencingToken)──► running
          ▲                                         │
          │ (backoff + jitter)                      ├──► needs_review ──► succeeded
     retry_wait ◄───────────────────────────────────┤
                                                    ├──► failed (terminal / exhausted)
                                                    └──► cancelled (cooperative checkpoint)
```

- **Checkpointing:** Substates (`uploaded → extracting → needs_review → committed`, etc.) write only if `fencingToken` matches the active lease.
- **Quota Ledger:** Reserve token/compile/repo budgets transactionally before enqueue; settle actual usage on completion and release unused reservations on failure/cancel.

---

## 6. Phased Build Plan & Exit Gates

| Phase | Deliverables | Exit Criteria |
| :--- | :--- | :--- |
| **Phase 1: Core Persistence & Auth** | Drizzle PostgreSQL schema + migrations + RLS, PGlite test harness, Supabase JWT middleware, Career/Resume CRUD, AES-256-GCM Groq vault | Cross-owner isolation tests pass; `409` conflict & restore tests pass; zero plaintext key leaks |
| **Phase 2: Durable Jobs & JD Tailoring Agent** | `jobs` table (`SKIP LOCKED`, heartbeats, fencing tokens), `apps/worker` runner, JD parser + evidence mapper + diff review UI | Locked fields survive bulk accept; cancelled/crashed jobs recover cleanly; zero invented metrics |
| **Phase 3: GitHub Repo Intelligence Agent** | GitHub App + Octokit, SHA-pinned tree discovery, secret filtering, module analysis, server-side `path:line` verifier, Projects UI | Truncated trees reported; citations verified against pinned SHA; zero repo code execution |
| **Phase 4: PDF Import & LaTeX/Poppler Export** | Text-PDF extraction + merge diff UI, Visual ↔ `.tex` round-trip, isolated `latexmk` + Poppler checks, PDF + `.tex` downloads | Scanned PDFs fail gracefully; compile errors preserve edits & last preview; no ZIP export |
| **Phase 5: Multi-Provider, Snapshots & Hardening** | OpenAI/Anthropic/Gemini adapters, frozen Application Snapshots, quota ledger, retention/deletion, hosted deployment | Provider conformance passes; quota exhaustion handled cleanly; full account erasure verified |

---

## 7. Explicit Non-Goals (Initial Scope)
OCR for scanned PDFs · Arbitrary `.sty`/`.cls` uploads or ZIP exports · Executing repository code · Webhook-first repo refresh · Real-time collaborative editing · Auto-applying to jobs · Universal ATS scoring · Billing/payments
