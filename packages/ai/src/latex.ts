import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  LatexExportResultSchema,
  type LatexExportResult,
  type ResumeSection,
} from "@cavite/contracts";

const execFileAsync = promisify(execFile);

/**
 * Generates a standalone, self-contained .tex file from structured resume sections
 * using standard documented TeX Live packages (no custom external assets).
 */
export function generateStandaloneLatex(
  title: string,
  sections: ResumeSection[]
): string {
  const safeTitle = escapeLatex(title);
  const body = sections
    .map((sec) => {
      const heading = escapeLatex(sec.heading);
      const lines = sec.content
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      if (lines.length === 0) return `\\subsection*{${heading}}`;

      const items = lines
        .map((l) => `  \\item ${escapeLatex(l.replace(/^[•\-*]\s*/, ""))}`)
        .join("\n");

      return `\\subsection*{${heading}}\n\\begin{itemize}[leftmargin=*]\n${items}\n\\end{itemize}`;
    })
    .join("\n\n");

  return `\\documentclass[10pt,a4paper]{article}
\\usepackage[margin=0.5in]{geometry}
\\usepackage{enumitem}
\\usepackage[T1]{fontenc}
\\setlist[itemize]{noitemsep, topsep=2pt, leftmargin=*}
\\begin{document}

\\section*{${safeTitle}}

${body}

\\end{document}
`;
}

/**
 * Compiles LaTeX in a per-job temporary directory with -no-shell-escape,
 * then runs Poppler (pdfinfo + pdftotext) checks on the output PDF.
 */
export async function compileAndCheckLatex(
  texSource: string
): Promise<LatexExportResult> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "cavite-tex-"));
  const texPath = path.join(tmpDir, "resume.tex");
  const pdfPath = path.join(tmpDir, "resume.pdf");

  try {
    await fs.writeFile(texPath, texSource, "utf8");

    try {
      await execFileAsync(
        "latexmk",
        ["-pdf", "-no-shell-escape", "-interaction=nonstopmode", "-halt-on-error", "resume.tex"],
        { cwd: tmpDir, timeout: 15000 }
      );
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === "ENOENT") {
        return LatexExportResultSchema.parse({
          texSource,
          compiledPdfBase64: null,
          compilerAvailable: false,
          popplerChecks: {
            extractableTextChars: 0,
            pageCount: null,
            warnings: ["latexmk is not installed on this host; standalone .tex export is ready."],
          },
          diagnostics: ["TeX Live (latexmk) not found on PATH."],
        });
      }

      const stderr = (err as { stderr?: string; stdout?: string })?.stdout ?? "";
      return LatexExportResultSchema.parse({
        texSource,
        compiledPdfBase64: null,
        compilerAvailable: true,
        popplerChecks: {
          extractableTextChars: 0,
          pageCount: null,
          warnings: ["Compilation failed; retained source edits."],
        },
        diagnostics: stderr.split(/\r?\n/).filter((l) => l.startsWith("!")).slice(0, 5),
      });
    }

    const pdfBytes = await fs.readFile(pdfPath);
    const popplerChecks = await runPopplerChecks(pdfPath);

    return LatexExportResultSchema.parse({
      texSource,
      compiledPdfBase64: pdfBytes.toString("base64"),
      compilerAvailable: true,
      popplerChecks,
      diagnostics: [],
    });
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

async function runPopplerChecks(pdfPath: string): Promise<{
  extractableTextChars: number;
  pageCount: number | null;
  warnings: string[];
}> {
  const warnings: string[] = [];
  let extractableTextChars = 0;
  let pageCount: number | null = null;

  try {
    const { stdout: textOut } = await execFileAsync("pdftotext", [pdfPath, "-"], {
      timeout: 5000,
    });
    extractableTextChars = textOut.replace(/\s+/g, "").length;
    if (extractableTextChars < 20) {
      warnings.push("Low extractable text detected in compiled PDF.");
    }
  } catch {
    warnings.push("Poppler pdftotext not available to verify text extraction.");
  }

  try {
    const { stdout: infoOut } = await execFileAsync("pdfinfo", [pdfPath], {
      timeout: 5000,
    });
    const match = infoOut.match(/Pages:\s+(\d+)/i);
    if (match) pageCount = Number(match[1]);
  } catch {
    // pdfinfo optional
  }

  return { extractableTextChars, pageCount, warnings };
}

function escapeLatex(text: string): string {
  return text
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([&%$#_{}])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}");
}
