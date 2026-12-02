import test from "node:test";
import assert from "node:assert/strict";
import { createDbHandle, PgCaviteStore } from "@cavite/db";
import { buildApp } from "../src/app.ts";

test("GET /health returns ok", async () => {
  const handle = await createDbHandle({ pgliteDir: "memory://" });
  try {
    const store = new PgCaviteStore(handle.db);
    const app = buildApp({ store });
    const res = await app.inject({ method: "GET", url: "/health" });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().ok, true);
  } finally {
    await handle.close();
  }
});

test("Resume optimistic concurrency rejects stale revision and restore creates new version", async () => {
  const handle = await createDbHandle({ pgliteDir: "memory://" });
  try {
    const store = new PgCaviteStore(handle.db);
    const app = buildApp({ store });
    const headers = { "x-cavite-owner": "alice" };

    const created = await app.inject({
      method: "POST",
      url: "/v1/resumes",
      headers,
      payload: { title: "v1 Resume", targetRole: "Backend" },
    });
    assert.equal(created.statusCode, 201);
    const resumeId = created.json().resume.id;

    const updated = await app.inject({
      method: "PATCH",
      url: `/v1/resumes/${resumeId}`,
      headers,
      payload: { title: "v2 Resume", expectedRevision: 1 },
    });
    assert.equal(updated.statusCode, 200);
    assert.equal(updated.json().resume.revision, 2);

    const stale = await app.inject({
      method: "PATCH",
      url: `/v1/resumes/${resumeId}`,
      headers,
      payload: { title: "stale", expectedRevision: 1 },
    });
    assert.equal(stale.statusCode, 409);

    const restored = await app.inject({
      method: "POST",
      url: `/v1/resumes/${resumeId}/restore`,
      headers,
      payload: { version: 1 },
    });
    assert.equal(restored.statusCode, 200);
    assert.equal(restored.json().resume.revision, 3);
    assert.equal(restored.json().resume.title, "v1 Resume");

    const otherOwner = await app.inject({
      method: "GET",
      url: `/v1/resumes/${resumeId}`,
      headers: { "x-cavite-owner": "bob" },
    });
    assert.equal(otherOwner.statusCode, 404);
  } finally {
    await handle.close();
  }
});

test("BYOK connection masks key, probes, and revokes cleanly", async () => {
  const handle = await createDbHandle({ pgliteDir: "memory://" });
  try {
    const store = new PgCaviteStore(handle.db);
    const app = buildApp({
      store,
      probeFn: async (provider, _key, model) => ({
        ok: true,
        provider,
        model,
        message: "Connected (mocked)",
      }),
    });
    const headers = { "x-cavite-owner": "alice" };

    const saved = await app.inject({
      method: "POST",
      url: "/v1/ai/connections",
      headers,
      payload: {
        provider: "groq",
        label: "My Groq Key",
        apiKey: "gsk_secret_1234567890wxyz",
      },
    });
    assert.equal(saved.statusCode, 201);
    const conn = saved.json().connection;
    assert.equal(conn.maskedKey, "gsk_••••wxyz");

    const probed = await app.inject({
      method: "POST",
      url: `/v1/ai/connections/${conn.id}/probe`,
      headers,
    });
    assert.equal(probed.statusCode, 200);
    assert.equal(probed.json().probe.ok, true);
    assert.equal(probed.json().connection.status, "verified");

    const revoked = await app.inject({
      method: "DELETE",
      url: `/v1/ai/connections/${conn.id}`,
      headers,
    });
    assert.equal(revoked.statusCode, 204);

    const list = await app.inject({
      method: "GET",
      url: "/v1/ai/connections",
      headers,
    });
    assert.equal(list.json().connections.length, 0);
  } finally {
    await handle.close();
  }
});

test("POST /v1/jobs enqueues and cancels a durable job", async () => {
  const handle = await createDbHandle({ pgliteDir: "memory://" });
  try {
    const store = new PgCaviteStore(handle.db);
    const app = buildApp({ store });
    const headers = { "x-cavite-owner": "alice" };

    const enq = await app.inject({
      method: "POST",
      url: "/v1/jobs",
      headers,
      payload: { type: "jd_tailor", payload: { jd: "Node.js" }, idempotencyKey: "k1" },
    });
    assert.equal(enq.statusCode, 202);
    const jobId = enq.json().job.id;

    const cancelled = await app.inject({
      method: "POST",
      url: `/v1/jobs/${jobId}/cancel`,
      headers,
    });
    assert.equal(cancelled.statusCode, 200);
    assert.equal(cancelled.json().job.status, "cancelled");
  } finally {
    await handle.close();
  }
});
