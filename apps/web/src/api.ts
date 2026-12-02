import type {
  AiConnectionView,
  ApplicationSnapshot,
  CareerEntry,
  CreateApplicationSnapshot,
  CreateCareerEntry,
  CreateResume,
  Job,
  LatexExportResult,
  ProviderId,
  Resume,
  SaveAiConnection,
  UpdateResume,
} from "@cavite/contracts";

const API_BASE =
  (import.meta as unknown as { env?: Record<string, string> }).env
    ?.VITE_API_URL ?? "http://localhost:3002";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message || `Request failed (${res.status})`);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  // Career Library
  listCareer: (type?: string) =>
    request<{ entries: CareerEntry[] }>(
      type ? `/v1/career?type=${encodeURIComponent(type)}` : "/v1/career"
    ),
  createCareer: (input: CreateCareerEntry) =>
    request<{ entry: CareerEntry }>("/v1/career", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  deleteCareer: (id: string) =>
    request<void>(`/v1/career/${id}`, { method: "DELETE" }),

  // Resumes
  listResumes: () => request<{ resumes: Resume[] }>("/v1/resumes"),
  createResume: (input: CreateResume) =>
    request<{ resume: Resume }>("/v1/resumes", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateResume: (id: string, input: UpdateResume) =>
    request<{ resume: Resume }>(`/v1/resumes/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  restoreResume: (id: string, version: number) =>
    request<{ resume: Resume }>(`/v1/resumes/${id}/restore`, {
      method: "POST",
      body: JSON.stringify({ version }),
    }),
  deleteResume: (id: string) =>
    request<void>(`/v1/resumes/${id}`, { method: "DELETE" }),

  // AI BYOK
  listModels: () =>
    request<{
      models: { id: string; label: string }[];
      catalog?: Record<ProviderId, { label: string; models: { id: string; label: string }[] }>;
    }>("/v1/ai/models"),
  listConnections: () =>
    request<{ connections: AiConnectionView[] }>("/v1/ai/connections"),
  saveConnection: (input: SaveAiConnection) =>
    request<{ connection: AiConnectionView }>("/v1/ai/connections", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  probeConnection: (id: string) =>
    request<{
      probe: { ok: boolean; message: string };
      connection?: AiConnectionView;
    }>(`/v1/ai/connections/${id}/probe`, { method: "POST" }),
  revokeConnection: (id: string) =>
    request<void>(`/v1/ai/connections/${id}`, { method: "DELETE" }),

  // JD Tailoring Agent
  startTailor: (resumeId: string, jdText: string, connectionId?: string) =>
    request<{ job: Job }>(`/v1/resumes/${resumeId}/tailor`, {
      method: "POST",
      body: JSON.stringify({ jdText, connectionId }),
    }),
  getJob: (jobId: string) => request<{ job: Job }>(`/v1/jobs/${jobId}`),

  // GitHub Repo Intelligence Agent
  analyzeRepo: (repoUrl: string, ref = "HEAD", connectionId?: string) =>
    request<{ job: Job }>("/v1/projects/analyze", {
      method: "POST",
      body: JSON.stringify({ repoUrl, ref, connectionId }),
    }),

  // Text-PDF Import & LaTeX/Poppler Export
  importPdf: (fileName: string, base64Pdf: string) =>
    request<{ job: Job }>("/v1/imports/pdf", {
      method: "POST",
      body: JSON.stringify({ fileName, base64Pdf }),
    }),
  exportResume: (resumeId: string) =>
    request<{ export: LatexExportResult }>(`/v1/resumes/${resumeId}/export`, {
      method: "POST",
    }),

  // Immutable Application Snapshots
  listApplications: () =>
    request<{ applications: ApplicationSnapshot[] }>("/v1/applications"),
  createApplication: (input: CreateApplicationSnapshot) =>
    request<{ application: ApplicationSnapshot }>("/v1/applications", {
      method: "POST",
      body: JSON.stringify(input),
    }),
};
