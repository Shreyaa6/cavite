# Cavite — Curate My CV

An evidence-led career library and role-specific resume workspace. See [`prd.md`](./prd.md) for the full specification.

## Structure

- `apps/web` — React + Vite + TypeScript frontend (Resumes home, Career Library, Projects, Split-pane Editor, AI Settings)
- `apps/api` — Fastify `/v1` API server
- `apps/worker` — Background worker scaffold (for future repo analysis, AI jobs, and LaTeX compilation)
- `packages/contracts` — Shared Zod schemas and TypeScript types
- `packages/db` — Database schema (Drizzle PostgreSQL) + local dev store
- `packages/ai` — AES-256-GCM BYOK key vault helpers and Groq adapter

## Quick Start

```bash
pnpm install
pnpm build
pnpm test
```

Run the API and web app in two terminals:

```bash
pnpm dev:api
pnpm dev:web
```
