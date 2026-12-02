# Cavite (CurateMyCV) — Resume Content, Technical Breakdown & Interview Guide

A complete reference for putting **Cavite** on your resume across **Full-Stack**, **Backend / Distributed Systems**, and **Applied / Agentic AI** roles—plus interview talking points.

> **Truth-First Note:** Numbers marked with **Verified** come directly from the codebase and test suite today (`16/16` passing tests, `6` workspace packages, `AES-256-GCM`, `15s` compile timeout, etc.). Any latency/throughput slots marked `[measure locally]` should be benchmarked on your own machine before putting them on a final resume.

---

## 1. Resume-Ready Bullet Points (By Role Track)

### Track A: Full-Stack Software Engineer
**Cavite (CurateMyCV) — Evidence-Led Resume & Career Archive Platform** | *TypeScript, React 19, Fastify, PostgreSQL, Drizzle ORM*
- Architected a **6-package pnpm monorepo** with shared **Zod** runtime contracts (`@cavite/contracts`), a **Fastify `/v1` REST API**, and a **React 19 + Vite** split-pane Overleaf-style editor with bidirectional **UI ↔ LaTeX** sync and live 1-page A4 preview.
- Implemented **optimistic concurrency control (`409 Conflict`)** via SQL revision preconditions (`WHERE id = $1 AND revision = $2`) and **immutable `resume_versions` + `application_snapshots`**, preventing silent overwrites across concurrent tabs and preserving historical applications.
- Built a **zero-cost local-to-cloud persistence layer** using **Drizzle ORM** backed by embedded **PGlite** locally and **PostgreSQL + Supabase Row-Level Security (RLS)** in production, passing **16 automated unit & integration tests** across 5 packages.

### Track B: Backend & Distributed Systems Engineer
**Cavite — Durable Job Queue, BYOK Security Vault & Sandbox Engine** | *Node.js, Fastify, PostgreSQL, Docker, TeX Live*
- Engineered a **PostgreSQL-backed durable job queue** using `SELECT ... FOR UPDATE SKIP LOCKED` for contention-free worker claims, **monotonic `fencingToken` checks** to fence out zombie workers after lease expiry, lease heartbeats, and **exponential backoff with jitter** (`maxAttempts = 3`).
- Designed an owner-scoped **BYOK credential vault** using **AES-256-GCM** with fresh 12-byte random IVs and **Additional Authenticated Data (AAD)** binding (`ownerId:connectionId:provider`), enforcing fail-closed key decoding and masked reads across **4 AI providers** (Groq, OpenAI, Anthropic, Gemini).
- Built an **isolated LaTeX & PDF verification pipeline** running `latexmk -no-shell-escape` in per-job temporary directories (`15s` timeout, unprivileged `node` Docker worker) with **Poppler** (`pdftotext` / `pdfinfo`) text-extraction and page-count checks.

### Track C: Applied AI / Agentic AI & Retrieval Engineer
**Cavite — Multi-Stage Evidence-Grounded AI Pipelines** | *TypeScript, Zod, Groq Llama 3, GitHub REST API, Poppler*
- Built a **3-stage JD Tailoring Agent** (JD requirement parser → Career Library evidence retrieval & gap mapper → scoped diff generator) that enforces **section-level locks server-side**, validates outputs against strict **Zod schemas**, and converts missing metrics into explicit user questions to prevent hallucinations.
- Implemented a **4-stage GitHub Repository Intelligence Agent** (`resolving_sha` → `discovering_tree` → `analyzing_modules` → `verifying_citations`) that pins branches to immutable **commit SHAs**, filters secrets/binaries/dependencies under a **10-file / 180-line-per-file** budget, and validates every `path:line` citation server-side.
- Developed a **Text-PDF Import Agent** with `%PDF-` magic-byte validation (`5 MB` cap), `pdftotext` extraction with pure-JS fallback, scanned-PDF detection, and duplicate-aware candidate proposals with page/line provenance.

---

## 2. Architecture Overview (For System Design Rounds)

```
[ React 19 + Vite (apps/web) ]
  ├── Landing Page (/) & Workspace (/app)
  └── Overleaf-Style 12-Section Accordion + Light LaTeX IDE + 1-Page Preview
           │  Bearer JWT (Supabase JWKS via jose) / Local Dev Mode
           ▼
[ Fastify /v1 API (apps/api) ]  ◄── Shared Zod Contracts (packages/contracts)
  ├── Career Library, Resumes (409 Optimistic Concurrency), Versions, Snapshots
  ├── AES-256-GCM BYOK Vault + Multi-Provider Probe (packages/ai)
  └── Enqueues Idempotent Jobs (ON CONFLICT DO NOTHING)
           │
           ▼
[ PostgreSQL + Drizzle + RLS (packages/db) ]
  ├── 6 Tables: career_entries, resumes, resume_versions, ai_connections, jobs, application_snapshots
  └── Dual-Mode: Embedded PGlite ($0 local dev/CI) ↔ Hosted PostgreSQL / Supabase
           │
           │  FOR UPDATE SKIP LOCKED + Monotonic Fencing Token + Heartbeats
           ▼
[ Background Worker (apps/worker) ]
  ├── jd_tailor     → Requirement Parser + Evidence Retrieval + Scoped Diffs
  ├── repo_analyze  → SHA Pinning + Secret Filter + Server-Side Line Verifier
  ├── pdf_import    → %PDF- Check + pdftotext + Duplicate Detection
  └── latex_compile → Isolated latexmk -no-shell-escape + Poppler Checks
```

---

## 3. Verified Metrics & Bounded Limits (Safe to Cite)

| Component | Verified Fact / Bound |
| :--- | :--- |
| **Monorepo & Test Suite** | `6` pnpm workspace packages; `16/16` automated tests passing across `contracts` (2), `ai` (6), `db` (3), `worker` (1), `api` (4) |
| **Database & Isolation** | `6` relational tables with PostgreSQL **Row-Level Security (`0001_rls.sql`)** + `expectedRevision` optimistic concurrency (`409`) |
| **Encryption & Auth** | **AES-256-GCM** (32-byte key, 12-byte IV, AAD context binding); **JWKS asymmetric JWT** verification (`iss`, `aud`, `exp`) via `jose` |
| **Job Queue Reliability** | `FOR UPDATE SKIP LOCKED`, `30s` lease window, `10s` heartbeat interval, monotonic `fencingToken`, `3` max attempts + exponential backoff + jitter |
| **Repo Agent Budgets** | Max `10` high-signal files, `180` lines/file, `80 KB` max file size; excludes `.env`/`.pem`/`.key`, `node_modules/`, binaries |
| **PDF & LaTeX Bounds** | `5 MB` PDF upload limit, `8s` `pdftotext` timeout, `15s` `latexmk -no-shell-escape` timeout, `10pt` `0.5in` 1-page `.tex` template |
| **Supported AI Providers** | `4` BYOK providers (`groq`, `openai`, `anthropic`, `gemini`) with explicit probes and zero silent fallback |

### Optional Benchmarks You Can Measure Yourself
If you want runtime latency/throughput numbers on your resume, run a quick local benchmark and plug in your measured values:
- `GET /v1/resumes` p95 latency: `[measure locally, e.g., < 12ms on PGlite]`
- `POST /v1/resumes/:id/tailor` end-to-end Groq Llama 3 latency: `[measure locally, e.g., ~1.2s]`
- `POST /v1/resumes/:id/export` (`latexmk` + Poppler check): `[measure locally in Docker]`

---

## 4. How to Frame the Retrieval / "RAG" Pipeline Honestly

In Cavite, JD tailoring and repo grounding follow a **structured retrieval-and-grounding pattern**:
1. **Indexing / Canonical Store:** Career facts (`career_entries`) and SHA-pinned repository modules (`repo_analyze`) are stored as structured, provenance-tagged records.
2. **Retrieval:** `mapEvidenceToRequirements` extracts non-stopword domain tokens from each parsed JD requirement, scores them against the candidate's Career Library, and retrieves the top-2 supporting `evidenceIds` (or flags an explicit `gap` if nothing matches).
3. **Grounded Generation + Verification:** Only retrieved evidence + unlocked resume sections are passed to the LLM (`temperature: 0.2`, `json_object` mode), and outputs are validated against `JdTailorResultSchema` (Zod) with server-side lock enforcement.
4. **Upgrade Path (If Asked in Interview):** You can explain that keyword/token scoring in `mapEvidenceToRequirements` is intentionally modular—it can be swapped for `pgvector` embeddings + hybrid BM25/cosine re-ranking in PostgreSQL without changing the API or `JdTailorResultSchema` contract.

---

## 5. Top Interview Questions & Crisp Answers

1. **How do you prevent two workers from running the same job or overwriting each other?**
   - Workers claim jobs with `SELECT ... FOR UPDATE SKIP LOCKED`, which skips locked rows instead of blocking. Every claim increments `fencing_token`. Heartbeats and completions check `WHERE fencing_token = $1`, so a stalled worker whose lease expired is rejected if another worker already reclaimed the job.
2. **How do you prevent an LLM from hallucinating metrics or overwriting locked sections?**
   - Two layers: (a) prompt instructions forbid inventing numbers and route missing metrics into `questions`, and (b) **server-side enforcement** drops any suggestion targeting a `locked: true` section and validates the entire payload with Zod (`JdTailorResultSchema`).
3. **Why use `PGlite` alongside Drizzle instead of SQLite?**
   - SQLite has different SQL dialects and lacks PostgreSQL features like `JSONB`, `TIMESTAMPTZ`, `FOR UPDATE SKIP LOCKED`, and Row-Level Security (`RLS`). `PGlite` runs real PostgreSQL in-process for $0 local dev/tests while using the exact same Drizzle schema deployed to Supabase.
4. **How do you keep user AI keys safe?**
   - Keys are encrypted server-side with **AES-256-GCM** using a 12-byte random IV and `ownerId:connectionId:provider` as **AAD** (preventing cross-owner ciphertext swapping). Reads return only masked suffixes (`gsk_••••abcd`), and the vault fails closed if the master key is missing.
