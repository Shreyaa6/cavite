import test from "node:test";
import assert from "node:assert/strict";
import { CreateCareerEntrySchema, CreateResumeSchema } from "../src/index.ts";

test("CreateCareerEntrySchema validates a valid project entry", () => {
  const parsed = CreateCareerEntrySchema.parse({
    type: "project",
    title: "Cavite Resume Engine",
    organization: "Personal",
    dateRange: "2026",
    description: "Built an evidence-led resume builder with TypeScript and Fastify.",
  });
  assert.equal(parsed.verificationState, "user_attested");
  assert.deepEqual(parsed.evidence, []);
});

test("CreateResumeSchema applies defaults cleanly", () => {
  const parsed = CreateResumeSchema.parse({
    title: "Backend Engineer Resume",
  });
  assert.equal(parsed.sourceMode, "visual");
  assert.deepEqual(parsed.sections, []);
});
