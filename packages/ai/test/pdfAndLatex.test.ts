import test from "node:test";
import assert from "node:assert/strict";
import { runPdfImportAgent } from "../src/pdfImport.ts";
import { generateStandaloneLatex } from "../src/latex.ts";

test("runPdfImportAgent rejects non-PDFs and detects scanned PDFs", async () => {
  await assert.rejects(
    () =>
      runPdfImportAgent({
        fileName: "not-a-pdf.txt",
        base64Pdf: Buffer.from("hello world").toString("base64"),
        existingEntries: [],
      }),
    /Invalid file signature/
  );

  const scanned = await runPdfImportAgent({
    fileName: "scanned.pdf",
    base64Pdf: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n").toString("base64"),
    existingEntries: [],
  });
  assert.equal(scanned.status, "unsupported_scanned");
  assert.equal(scanned.candidates.length, 0);
});

test("generateStandaloneLatex escapes special characters cleanly", () => {
  const tex = generateStandaloneLatex("Backend & Systems_2026", [
    {
      id: "s1",
      heading: "Experience",
      content: "• Improved p99 latency by 40% using $100k budget.",
      locked: false,
    },
  ]);

  assert.ok(tex.includes("\\documentclass[10pt,a4paper]{article}"));
  assert.ok(tex.includes("Backend \\& Systems\\_2026"));
  assert.ok(tex.includes("40\\%"));
  assert.ok(tex.includes("\\$100k"));
});
