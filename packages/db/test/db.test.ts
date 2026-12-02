import test from "node:test";
import assert from "node:assert/strict";
import { createDbHandle } from "../src/client.ts";
import { ConflictError, FencingError, PgCaviteStore } from "../src/store.ts";

test("PgCaviteStore enforces optimistic concurrency and immutable restore", async () => {
  const handle = await createDbHandle({ pgliteDir: "memory://" });
  try {
    const store = new PgCaviteStore(handle.db);
    const created = await store.createResume("alice", {
      title: "v1 Resume",
      targetRole: "Backend",
      sections: [],
      latexSource: "",
      sourceMode: "visual",
    });
    assert.equal(created.revision, 1);

    const updated = await store.updateResume("alice", created.id, {
      title: "v2 Resume",
      expectedRevision: 1,
    });
    assert.equal(updated.revision, 2);

    await assert.rejects(
      () =>
        store.updateResume("alice", created.id, {
          title: "stale overwrite",
          expectedRevision: 1,
        }),
      ConflictError
    );

    const restored = await store.restoreResumeVersion("alice", created.id, 1);
    assert.equal(restored.revision, 3);
    assert.equal(restored.title, "v1 Resume");
    assert.equal(restored.versions.length, 3);
  } finally {
    await handle.close();
  }
});

test("Durable job queue handles idempotency, SKIP LOCKED claim, and fencing tokens", async () => {
  const handle = await createDbHandle({ pgliteDir: "memory://" });
  try {
    const store = new PgCaviteStore(handle.db);

    // Enqueue twice with same idempotencyKey -> returns single job
    const j1 = await store.enqueueJob("alice", "jd_tailor", { jd: "Go" }, "key-1");
    const j2 = await store.enqueueJob("alice", "jd_tailor", { jd: "Go" }, "key-1");
    assert.equal(j1.id, j2.id);
    assert.equal(j1.fencingToken, 0);

    // Claim job -> fencingToken becomes 1
    const claimed = await store.claimNextJob(30);
    assert.ok(claimed);
    assert.equal(claimed.id, j1.id);
    assert.equal(claimed.fencingToken, 1);
    assert.equal(claimed.attempt, 1);

    // Second worker claiming immediately gets null (already running)
    const secondClaim = await store.claimNextJob(30);
    assert.equal(secondClaim, null);

    // Stale fencing token (0) is rejected
    await assert.rejects(
      () => store.heartbeatJob(claimed.id, 0),
      FencingError
    );

    // Valid fencing token (1) completes job cleanly
    const done = await store.completeJob(
      claimed.id,
      1,
      "needs_review",
      "diff_ready",
      { suggestions: 3 }
    );
    assert.equal(done.status, "needs_review");
    assert.deepEqual(done.result, { suggestions: 3 });
  } finally {
    await handle.close();
  }
});

test("ApplicationSnapshot freezes exact resume version across later edits", async () => {
  const handle = await createDbHandle({ pgliteDir: "memory://" });
  try {
    const store = new PgCaviteStore(handle.db);
    const resume = await store.createResume("alice", {
      title: "Frozen Resume v1",
      targetRole: "Backend",
      sections: [],
      latexSource: "",
      sourceMode: "visual",
    });

    const snap = await store.createApplicationSnapshot("alice", {
      resumeId: resume.id,
      company: "Acme Corp",
      roleTitle: "Backend Engineer",
      jdText: "Go + PostgreSQL",
    });
    assert.equal(snap.resumeVersion, 1);
    assert.equal(snap.resumeSnapshot.title, "Frozen Resume v1");

    // Mutate resume to v2 -> snapshot must remain v1
    await store.updateResume("alice", resume.id, {
      title: "Edited Resume v2",
      expectedRevision: 1,
    });

    const allSnaps = await store.listApplicationSnapshots("alice");
    assert.equal(allSnaps.length, 1);
    assert.equal(allSnaps[0].resumeSnapshot.title, "Frozen Resume v1");
  } finally {
    await handle.close();
  }
});
