import test from "node:test";
import assert from "node:assert/strict";
import { createDbHandle, PgCaviteStore } from "@cavite/db";
import { processNextJob } from "../src/index.ts";

test("worker claims, checkpoints, and completes a job", async () => {
  const handle = await createDbHandle({ pgliteDir: "memory://" });
  try {
    const store = new PgCaviteStore(handle.db);
    const job = await store.enqueueJob("alice", "jd_tailor", { jd: "Go" }, "w1");

    const ran = await processNextJob(store, {
      jd_tailor: async ({ checkpoint }) => {
        await checkpoint("mapping_evidence");
        return {
          status: "needs_review",
          substate: "diff_ready",
          result: { matchedCount: 2 },
        };
      },
    });

    assert.equal(ran, true);
    const updated = await store.getJob("alice", job.id);
    assert.equal(updated.status, "needs_review");
    assert.equal(updated.substate, "diff_ready");
    assert.deepEqual(updated.result, { matchedCount: 2 });
  } finally {
    await handle.close();
  }
});
