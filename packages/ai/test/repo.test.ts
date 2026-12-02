import test from "node:test";
import assert from "node:assert/strict";
import { runRepoAnalyzeAgent } from "../src/repo.ts";

test("runRepoAnalyzeAgent pins SHA, filters secrets, and validates line citations", async () => {
  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes("/commits/")) {
      return new Response(JSON.stringify({ sha: "abc1234567890" }), { status: 200 });
    }
    if (url.includes("/git/trees/")) {
      return new Response(
        JSON.stringify({
          truncated: false,
          tree: [
            { path: ".env.production", type: "blob", size: 120 },
            { path: "node_modules/pkg/index.js", type: "blob", size: 200 },
            { path: "src/server.ts", type: "blob", size: 500 },
            { path: "logo.png", type: "blob", size: 2000 },
          ],
        }),
        { status: 200 }
      );
    }
    if (url.includes("raw.githubusercontent.com")) {
      return new Response("import Fastify from 'fastify';\nexport const app = Fastify();\n", {
        status: 200,
      });
    }
    return new Response("Not found", { status: 404 });
  };

  const result = await runRepoAnalyzeAgent({
    repoUrl: "https://github.com/acme/hyper-cache",
    ref: "main",
    fetchFn: mockFetch,
  });

  assert.equal(result.repoFullName, "acme/hyper-cache");
  assert.equal(result.coverage.commitSha, "abc1234567890");
  assert.equal(result.coverage.filesAnalyzed, 1);
  assert.ok(result.coverage.skippedReasons.includes("potential secret files excluded"));
  assert.equal(result.claims.length, 1);
  assert.equal(result.claims[0].citation.path, "src/server.ts");
  assert.equal(result.claims[0].verified, true);
  assert.equal(result.claims[0].needsAuthorshipConfirm, true);
});
