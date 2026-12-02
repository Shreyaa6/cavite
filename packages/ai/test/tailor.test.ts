import test from "node:test";
import assert from "node:assert/strict";
import { runJdTailorAgent } from "../src/tailor.ts";

test("runJdTailorAgent respects locked sections and reports honest gaps", async () => {
  const result = await runJdTailorAgent({
    jdText: `
      Requirements:
      - Build Fastify and PostgreSQL backend services
      - Experience with Kubernetes and Terraform
    `,
    sections: [
      { id: "s1", heading: "Summary", content: "Backend developer.", locked: false },
      { id: "s2", heading: "Projects", content: "Locked project.", locked: true },
    ],
    careerEntries: [
      {
        id: "c1",
        ownerId: "alice",
        type: "experience",
        title: "Backend Intern",
        organization: "Acme",
        dateRange: "2026",
        description: "Built Fastify APIs and PostgreSQL migrations.",
        verificationState: "user_attested",
        evidence: [],
        revision: 1,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      },
    ],
  });

  assert.equal(result.mode, "local-heuristic");
  // Locked section s2 must never appear in suggestions
  assert.ok(result.suggestions.every((s) => s.sectionId !== "s2"));
  // Kubernetes/Terraform has no evidence -> gap
  assert.ok(result.matches.some((m) => m.status === "gap"));
  // Missing metrics triggers a clarifying question
  assert.ok(result.suggestions[0]?.questions.length > 0);
});
