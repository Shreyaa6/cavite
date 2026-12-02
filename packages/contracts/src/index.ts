import { z } from "zod";

// --- Career Library ---

export const CareerEntryTypeSchema = z.enum([
  "experience",
  "education",
  "project",
  "achievement",
]);
export type CareerEntryType = z.infer<typeof CareerEntryTypeSchema>;

export const VerificationStateSchema = z.enum([
  "user_attested",
  "source_supported",
]);
export type VerificationState = z.infer<typeof VerificationStateSchema>;

export const EvidenceRefSchema = z.object({
  id: z.string(),
  kind: z.enum(["manual", "github_sha", "pdf_span", "external_profile"]),
  label: z.string().min(1),
  url: z.string().optional(),
  commitSha: z.string().optional(),
  path: z.string().optional(),
  lineRange: z.string().optional(),
});
export type EvidenceRef = z.infer<typeof EvidenceRefSchema>;

export const CreateCareerEntrySchema = z.object({
  type: CareerEntryTypeSchema,
  title: z.string().min(1).max(160),
  organization: z.string().max(160).default(""),
  dateRange: z.string().max(80).default(""),
  description: z.string().min(1).max(4000),
  verificationState: VerificationStateSchema.default("user_attested"),
  evidence: z.array(EvidenceRefSchema).default([]),
});
export type CreateCareerEntry = z.infer<typeof CreateCareerEntrySchema>;

export const CareerEntrySchema = CreateCareerEntrySchema.extend({
  id: z.string(),
  ownerId: z.string(),
  revision: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CareerEntry = z.infer<typeof CareerEntrySchema>;

// --- Resumes & Versions ---

export const ResumeSectionSchema = z.object({
  id: z.string(),
  heading: z.string().min(1).max(100),
  content: z.string().max(10000),
  locked: z.boolean().default(false),
  sourceEntryId: z.string().optional(),
});
export type ResumeSection = z.infer<typeof ResumeSectionSchema>;

export const CreateResumeSchema = z.object({
  title: z.string().min(1).max(120),
  targetRole: z.string().max(120).default(""),
  sections: z.array(ResumeSectionSchema).default([]),
  latexSource: z.string().default(""),
  sourceMode: z.enum(["visual", "latex"]).default("visual"),
});
export type CreateResume = z.infer<typeof CreateResumeSchema>;

export const UpdateResumeSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  targetRole: z.string().max(120).optional(),
  sections: z.array(ResumeSectionSchema).optional(),
  latexSource: z.string().optional(),
  sourceMode: z.enum(["visual", "latex"]).optional(),
  expectedRevision: z.number().int().positive(),
});
export type UpdateResume = z.infer<typeof UpdateResumeSchema>;

export const ResumeVersionSchema = z.object({
  version: z.number().int().positive(),
  mode: z.enum(["visual", "latex"]),
  title: z.string(),
  sections: z.array(ResumeSectionSchema),
  latexSource: z.string(),
  note: z.string().default(""),
  createdAt: z.string(),
});
export type ResumeVersion = z.infer<typeof ResumeVersionSchema>;

export const ResumeSchema = z.object({
  id: z.string(),
  ownerId: z.string(),
  title: z.string(),
  targetRole: z.string(),
  revision: z.number().int().positive(),
  sourceMode: z.enum(["visual", "latex"]),
  sections: z.array(ResumeSectionSchema),
  latexSource: z.string(),
  versions: z.array(ResumeVersionSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Resume = z.infer<typeof ResumeSchema>;

// --- AI BYOK Connections ---

export const ProviderIdSchema = z.enum(["groq", "openai", "anthropic", "gemini"]);
export type ProviderId = z.infer<typeof ProviderIdSchema>;

export const SaveAiConnectionSchema = z.object({
  provider: ProviderIdSchema,
  label: z.string().min(1).max(80).default("Default Key"),
  apiKey: z.string().min(8).max(300),
  defaultModel: z.string().min(1).max(120).default("llama-3.3-70b-versatile"),
});
export type SaveAiConnection = z.infer<typeof SaveAiConnectionSchema>;

export const AiConnectionViewSchema = z.object({
  id: z.string(),
  provider: ProviderIdSchema,
  label: z.string(),
  maskedKey: z.string(),
  defaultModel: z.string(),
  status: z.enum(["saved", "verified", "revoked"]),
  updatedAt: z.string(),
});
export type AiConnectionView = z.infer<typeof AiConnectionViewSchema>;

// --- Durable Async Jobs ---

export const JobTypeSchema = z.enum([
  "jd_tailor",
  "repo_analyze",
  "pdf_import",
  "latex_compile",
]);
export type JobType = z.infer<typeof JobTypeSchema>;

export const JobStatusSchema = z.enum([
  "queued",
  "running",
  "retry_wait",
  "needs_review",
  "succeeded",
  "failed",
  "cancelled",
]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const JobSchema = z.object({
  id: z.string(),
  ownerId: z.string(),
  type: JobTypeSchema,
  status: JobStatusSchema,
  substate: z.string(),
  payload: z.record(z.unknown()),
  result: z.record(z.unknown()).nullable(),
  error: z.string().nullable(),
  fencingToken: z.number().int().nonnegative(),
  attempt: z.number().int().nonnegative(),
  maxAttempts: z.number().int().positive(),
  idempotencyKey: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Job = z.infer<typeof JobSchema>;

// --- JD Tailoring Agent ---

export const JdRequirementSchema = z.object({
  id: z.string(),
  category: z.enum(["required", "preferred", "responsibility"]),
  text: z.string(),
});
export type JdRequirement = z.infer<typeof JdRequirementSchema>;

export const JdMatchItemSchema = z.object({
  requirementId: z.string(),
  requirementText: z.string(),
  status: z.enum(["matched", "partial", "gap"]),
  evidenceIds: z.array(z.string()),
  note: z.string(),
});
export type JdMatchItem = z.infer<typeof JdMatchItemSchema>;

export const TailorSuggestionSchema = z.object({
  id: z.string(),
  sectionId: z.string(),
  sectionHeading: z.string(),
  before: z.string(),
  after: z.string(),
  rationale: z.string(),
  evidenceIds: z.array(z.string()),
  questions: z.array(z.string()),
});
export type TailorSuggestion = z.infer<typeof TailorSuggestionSchema>;

export const JdTailorResultSchema = z.object({
  mode: z.enum(["groq", "local-heuristic"]),
  model: z.string(),
  promptVersion: z.string(),
  requirements: z.array(JdRequirementSchema),
  matches: z.array(JdMatchItemSchema),
  suggestions: z.array(TailorSuggestionSchema),
});
export type JdTailorResult = z.infer<typeof JdTailorResultSchema>;

export const StartTailorRequestSchema = z.object({
  jdText: z.string().min(20).max(12000),
  connectionId: z.string().optional(),
});
export type StartTailorRequest = z.infer<typeof StartTailorRequestSchema>;

// --- GitHub Repo Intelligence Agent ---

export const StartRepoAnalyzeRequestSchema = z.object({
  repoUrl: z.string().min(3).max(300),
  ref: z.string().max(120).default("HEAD"),
  connectionId: z.string().optional(),
});
export type StartRepoAnalyzeRequest = z.infer<typeof StartRepoAnalyzeRequestSchema>;

export const RepoCoverageSchema = z.object({
  commitSha: z.string(),
  ref: z.string(),
  totalFilesSeen: z.number().int().nonnegative(),
  filesAnalyzed: z.number().int().nonnegative(),
  filesSkipped: z.number().int().nonnegative(),
  truncated: z.boolean(),
  skippedReasons: z.array(z.string()),
});
export type RepoCoverage = z.infer<typeof RepoCoverageSchema>;

export const RepoClaimSchema = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  citation: z.object({
    commitSha: z.string(),
    path: z.string(),
    startLine: z.number().int().positive(),
    endLine: z.number().int().positive(),
  }),
  verified: z.boolean(),
  needsAuthorshipConfirm: z.boolean(),
});
export type RepoClaim = z.infer<typeof RepoClaimSchema>;

export const RepoAnalyzeResultSchema = z.object({
  repoFullName: z.string(),
  mode: z.enum(["groq", "local-heuristic"]),
  model: z.string(),
  coverage: RepoCoverageSchema,
  claims: z.array(RepoClaimSchema),
});
export type RepoAnalyzeResult = z.infer<typeof RepoAnalyzeResultSchema>;

// --- Text-PDF Import Agent ---

export const StartPdfImportRequestSchema = z.object({
  fileName: z.string().min(1).max(200),
  base64Pdf: z.string().min(8),
  connectionId: z.string().optional(),
});
export type StartPdfImportRequest = z.infer<typeof StartPdfImportRequestSchema>;

export const PdfImportCandidateSchema = z.object({
  id: z.string(),
  type: CareerEntryTypeSchema,
  title: z.string(),
  organization: z.string(),
  dateRange: z.string(),
  description: z.string(),
  pageNumber: z.number().int().positive(),
  sourceSpan: z.string(),
  duplicateOfId: z.string().nullable(),
});
export type PdfImportCandidate = z.infer<typeof PdfImportCandidateSchema>;

export const PdfImportResultSchema = z.object({
  fileName: z.string(),
  pageCount: z.number().int().nonnegative(),
  extractedChars: z.number().int().nonnegative(),
  status: z.enum(["ok", "unsupported_scanned"]),
  message: z.string(),
  candidates: z.array(PdfImportCandidateSchema),
});
export type PdfImportResult = z.infer<typeof PdfImportResultSchema>;

// --- LaTeX Generation & Poppler Checks ---

export const LatexExportResultSchema = z.object({
  texSource: z.string(),
  compiledPdfBase64: z.string().nullable(),
  compilerAvailable: z.boolean(),
  popplerChecks: z.object({
    extractableTextChars: z.number().int().nonnegative(),
    pageCount: z.number().int().nullable(),
    warnings: z.array(z.string()),
  }),
  diagnostics: z.array(z.string()),
});
export type LatexExportResult = z.infer<typeof LatexExportResultSchema>;

// --- Immutable Application Snapshots ---

export const CreateApplicationSnapshotSchema = z.object({
  resumeId: z.string().min(1),
  company: z.string().min(1).max(120),
  roleTitle: z.string().min(1).max(120),
  jdText: z.string().max(12000).default(""),
});
export type CreateApplicationSnapshot = z.infer<typeof CreateApplicationSnapshotSchema>;

export const ApplicationSnapshotSchema = z.object({
  id: z.string(),
  ownerId: z.string(),
  resumeId: z.string(),
  resumeVersion: z.number().int().positive(),
  company: z.string(),
  roleTitle: z.string(),
  jdText: z.string(),
  resumeSnapshot: ResumeVersionSchema,
  createdAt: z.string(),
});
export type ApplicationSnapshot = z.infer<typeof ApplicationSnapshotSchema>;
