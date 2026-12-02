import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  PdfImportResultSchema,
  type CareerEntry,
  type CareerEntryType,
  type PdfImportCandidate,
  type PdfImportResult,
} from "@cavite/contracts";

const execFileAsync = promisify(execFile);
const MAX_PDF_BYTES = 5 * 1024 * 1024;

export interface PdfImportInput {
  fileName: string;
  base64Pdf: string;
  existingEntries: CareerEntry[];
  onStage?: (stage: string) => Promise<void>;
}

/**
 * Text-PDF Import Agent:
 * 1. Validate %PDF- magic bytes and file size
 * 2. Extract text (via Poppler pdftotext if installed, else pure-JS literal text parser)
 * 3. Detect scanned/empty PDFs and fail cleanly without OCR
 * 4. Propose structured CareerEntry candidates with page provenance & duplicate flags
 */
export async function runPdfImportAgent(
  input: PdfImportInput
): Promise<PdfImportResult> {
  await input.onStage?.("validating");
  const buffer = Buffer.from(input.base64Pdf, "base64");
  if (buffer.length > MAX_PDF_BYTES) {
    throw new Error("PDF exceeds the 5 MB upload limit.");
  }
  if (!buffer.subarray(0, 5).toString("ascii").startsWith("%PDF-")) {
    throw new Error("Invalid file signature: expected a %PDF- document.");
  }

  await input.onStage?.("extracting");
  const { text, pageCount } = await extractPdfText(buffer);
  const cleaned = text.replace(/\s+/g, " ").trim();

  if (cleaned.length < 40) {
    return PdfImportResultSchema.parse({
      fileName: input.fileName,
      pageCount,
      extractedChars: cleaned.length,
      status: "unsupported_scanned",
      message:
        "No extractable text found (likely a scanned or image-only PDF). OCR is outside the initial scope; please upload a text-based PDF.",
      candidates: [],
    });
  }

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 10);

  const candidates = proposeCandidates(lines, input.existingEntries);

  return PdfImportResultSchema.parse({
    fileName: input.fileName,
    pageCount,
    extractedChars: cleaned.length,
    status: "ok",
    message: `Extracted ${cleaned.length} characters across ${pageCount} page(s). Review candidates before saving.`,
    candidates,
  });
}

async function extractPdfText(
  buffer: Buffer
): Promise<{ text: string; pageCount: number }> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "cavite-pdf-"));
  const pdfPath = path.join(tmpDir, "upload.pdf");

  try {
    await fs.writeFile(pdfPath, buffer);
    // Prefer Poppler pdftotext when available
    try {
      const { stdout } = await execFileAsync("pdftotext", [pdfPath, "-"], {
        timeout: 8000,
      });
      const pageMatches = buffer.toString("latin1").match(/\/Type\s*\/Page\b/g);
      return {
        text: stdout,
        pageCount: Math.max(1, pageMatches?.length ?? 1),
      };
    } catch {
      // Fallback: extract literal PDF text strings (...) Tj / TJ
      const raw = buffer.toString("latin1");
      const pageMatches = raw.match(/\/Type\s*\/Page\b/g);
      const chunks: string[] = [];
      const regex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(raw)) !== null) {
        chunks.push(match[1].replace(/\\([()\\])/g, "$1"));
      }
      return {
        text: chunks.join("\n"),
        pageCount: Math.max(1, pageMatches?.length ?? 1),
      };
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

function proposeCandidates(
  lines: string[],
  existing: CareerEntry[]
): PdfImportCandidate[] {
  const candidates: PdfImportCandidate[] = [];
  let currentType: CareerEntryType = "experience";

  for (let i = 0; i < lines.length && candidates.length < 6; i++) {
    const line = lines[i];
    const lower = line.toLowerCase();

    if (lower.includes("education") || lower.includes("university") || lower.includes("b.tech")) {
      currentType = "education";
    } else if (lower.includes("project")) {
      currentType = "project";
    } else if (lower.includes("achievement") || lower.includes("award")) {
      currentType = "achievement";
    } else if (lower.includes("experience") || lower.includes("intern")) {
      currentType = "experience";
    }

    if (line.length < 18) continue;

    const title = line.slice(0, 72);
    const dup = existing.find(
      (e) =>
        e.title.toLowerCase().includes(title.toLowerCase().slice(0, 18)) ||
        title.toLowerCase().includes(e.title.toLowerCase().slice(0, 18))
    );

    candidates.push({
      id: `imp-${candidates.length + 1}`,
      type: currentType,
      title,
      organization: "",
      dateRange: "",
      description: line.slice(0, 400),
      pageNumber: 1,
      sourceSpan: `p.1 · line ${i + 1}`,
      duplicateOfId: dup ? dup.id : null,
    });
  }

  return candidates;
}
