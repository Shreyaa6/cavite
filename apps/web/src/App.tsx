import { useEffect, useState } from "react";
import type {
  AiConnectionView,
  ApplicationSnapshot,
  CareerEntry,
  CareerEntryType,
  Job,
  PdfImportResult,
  ProviderId,
  RepoAnalyzeResult,
  Resume,
} from "@cavite/contracts";
import { api } from "./api";
import { LandingPage } from "./LandingPage";
import { ResumeBuilder } from "./ResumeBuilder";

type Tab = "resumes" | "library" | "projects" | "applications" | "ai";

export function App() {
  const [inWorkspace, setInWorkspace] = useState(
    () => window.location.pathname !== "/"
  );
  const [tab, setTab] = useState<Tab>("resumes");
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [entries, setEntries] = useState<CareerEntry[]>([]);
  const [applications, setApplications] = useState<ApplicationSnapshot[]>([]);
  const [connections, setConnections] = useState<AiConnectionView[]>([]);
  const [models, setModels] = useState<{ id: string; label: string }[]>([]);
  const [catalog, setCatalog] = useState<
    Record<string, { label: string; models: { id: string; label: string }[] }>
  >({});
  const [activeResume, setActiveResume] = useState<Resume | null>(null);
  const [search, setSearch] = useState("");
  const [showImport, setShowImport] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function refreshAll() {
    try {
      setError(null);
      const [r, c, ai, m, apps] = await Promise.all([
        api.listResumes(),
        api.listCareer(),
        api.listConnections(),
        api.listModels(),
        api.listApplications(),
      ]);
      setResumes(r.resumes);
      setEntries(c.entries);
      setConnections(ai.connections);
      setModels(m.models);
      if (m.catalog) setCatalog(m.catalog);
      setApplications(apps.applications);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load data");
    }
  }

  useEffect(() => {
    void refreshAll();
    const onPop = () => setInWorkspace(window.location.pathname !== "/");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function navigateTo(workspace: boolean) {
    const nextPath = workspace ? "/app" : "/";
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, "", nextPath);
    }
    setInWorkspace(workspace);
  }

  if (!inWorkspace) {
    return <LandingPage onLaunch={() => navigateTo(true)} />;
  }

  async function handleCreateResume() {
    const title = window.prompt("Resume title:", "New Role Resume");
    if (!title?.trim()) return;
    try {
      const { resume } = await api.createResume({
        title: title.trim(),
        targetRole: "Software Engineer",
        sourceMode: "visual",
        sections: [
          {
            id: crypto.randomUUID(),
            heading: "Summary",
            content: "Write a concise, evidence-backed summary.",
            locked: false,
          },
        ],
        latexSource: "",
      });
      setResumes((prev) => [resume, ...prev]);
      setActiveResume(resume);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create resume");
    }
  }

  async function handleDeleteResume(id: string) {
    if (!window.confirm("Delete this resume and its version history?")) return;
    await api.deleteResume(id);
    setResumes((prev) => prev.filter((r) => r.id !== id));
    if (activeResume?.id === id) setActiveResume(null);
  }

  if (activeResume) {
    return (
      <ResumeBuilder
        resume={activeResume}
        entries={entries}
        connections={connections}
        onBack={() => setActiveResume(null)}
        onUpdated={(updated) => {
          setActiveResume(updated);
          setResumes((prev) =>
            prev.map((r) => (r.id === updated.id ? updated : r))
          );
        }}
        onError={setError}
        onNotice={setNotice}
      />
    );
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <div>
          <div
            className="wordmark"
            style={{ cursor: "pointer" }}
            onClick={() => navigateTo(false)}
            title="Back to landing page"
          >
            cavite
          </div>
          <nav className="nav-list">
            <button
              className={`nav-btn ${tab === "resumes" ? "active" : ""}`}
              onClick={() => {
                setTab("resumes");
                setActiveResume(null);
              }}
            >
              Resumes
            </button>
            <button
              className={`nav-btn ${tab === "library" ? "active" : ""}`}
              onClick={() => {
                setTab("library");
                setActiveResume(null);
              }}
            >
              Career library
            </button>
            <button
              className={`nav-btn ${tab === "projects" ? "active" : ""}`}
              onClick={() => {
                setTab("projects");
                setActiveResume(null);
              }}
            >
              Projects
            </button>
            <button
              className={`nav-btn ${tab === "applications" ? "active" : ""}`}
              onClick={() => {
                setTab("applications");
                setActiveResume(null);
              }}
            >
              Applications
            </button>
            <button
              className={`nav-btn ${tab === "ai" ? "active" : ""}`}
              onClick={() => {
                setTab("ai");
                setActiveResume(null);
              }}
            >
              AI settings
            </button>
          </nav>
        </div>
        <div className="demo-pill">Local dev · demo-user</div>
      </aside>

      <main className="main">
        {error && <div className="alert">{error}</div>}
        {notice && <div className="alert alert-info">{notice}</div>}

        {tab === "resumes" ? (
          <section>
            <div className="page-header">
              <h1 className="page-title">Your resumes</h1>
              <div className="actions-row">
                <button
                  className="btn-text"
                  onClick={() => setShowImport((s) => !s)}
                >
                  Import PDF
                </button>
                <button className="btn-primary" onClick={handleCreateResume}>
                  New resume
                </button>
              </div>
            </div>

            {showImport && (
              <PdfImportPanel
                onSaved={(entry) => {
                  setEntries((prev) => [entry, ...prev]);
                  setNotice(`Imported "${entry.title}" into Career Library.`);
                }}
                onError={setError}
              />
            )}

            <input
              className="search-input"
              placeholder="Search resumes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            <div className="list-card">
              {resumes
                .filter((r) =>
                  r.title.toLowerCase().includes(search.toLowerCase())
                )
                .map((r) => (
                  <div className="list-row" key={r.id}>
                    <div>
                      <div
                        className="row-title"
                        onClick={() => setActiveResume(r)}
                      >
                        {r.title}
                      </div>
                      <div className="row-meta">
                        Rev {r.revision} · {r.sourceMode} · Updated{" "}
                        {new Date(r.updatedAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="actions-row">
                      <button
                        className="btn-secondary"
                        onClick={() => setActiveResume(r)}
                      >
                        Open
                      </button>
                      <button
                        className="btn-text btn-danger"
                        onClick={() => handleDeleteResume(r.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              {resumes.length === 0 && (
                <div className="list-row row-meta">
                  No resumes yet. Click "New resume" to start.
                </div>
              )}
            </div>
          </section>
        ) : tab === "library" || tab === "projects" ? (
          <>
            {tab === "projects" && (
              <RepoScannerPanel
                connections={connections}
                onSaved={(entry) => {
                  setEntries((prev) => [entry, ...prev]);
                  setNotice(`Saved verified project "${entry.title}" to Career Library.`);
                }}
                onError={setError}
              />
            )}
            <CareerLibraryView
              entries={
                tab === "projects"
                  ? entries.filter((e) => e.type === "project")
                  : entries
              }
              defaultType={tab === "projects" ? "project" : "experience"}
              title={tab === "projects" ? "Projects" : "Career library"}
              onCreated={(entry) => setEntries((prev) => [entry, ...prev])}
              onDeleted={(id) =>
                setEntries((prev) => prev.filter((e) => e.id !== id))
              }
              onError={setError}
            />
          </>
        ) : tab === "applications" ? (
          <ApplicationsView applications={applications} />
        ) : (
          <AiSettingsView
            connections={connections}
            models={models}
            catalog={catalog}
            onSaved={(c) => setConnections((prev) => [c, ...prev])}
            onUpdated={(c) =>
              setConnections((prev) =>
                prev.map((item) => (item.id === c.id ? c : item))
              )
            }
            onRevoked={(id) =>
              setConnections((prev) => prev.filter((c) => c.id !== id))
            }
            onError={setError}
            onNotice={setNotice}
          />
        )}
      </main>
    </div>
  );
}

function PdfImportPanel(props: {
  onSaved: (entry: CareerEntry) => void;
  onError: (msg: string | null) => void;
}) {
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      props.onError(null);
      setBusy(true);
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = "";
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      const base64Pdf = btoa(binary);

      const { job: created } = await api.importPdf(file.name, base64Pdf);
      setJob(created);

      let current = created;
      for (let i = 0; i < 20; i++) {
        if (
          current.status === "needs_review" ||
          current.status === "succeeded" ||
          current.status === "failed"
        ) {
          break;
        }
        await new Promise((r) => setTimeout(r, 350));
        const polled = await api.getJob(current.id);
        current = polled.job;
        setJob(current);
      }
      if (current.status === "failed") {
        props.onError(current.error || "PDF import failed.");
      }
    } catch (err) {
      props.onError(err instanceof Error ? err.message : "Failed to import PDF");
    } finally {
      setBusy(false);
    }
  }

  const result = job?.result as unknown as PdfImportResult | undefined;

  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <strong style={{ display: "block", marginBottom: 6 }}>
        Text-PDF Resume Import (No OCR)
      </strong>
      <div className="actions-row">
        <input type="file" accept="application/pdf" onChange={handleFileChange} disabled={busy} />
        {job && (
          <span className="badge">
            {job.status} · {job.substate}
          </span>
        )}
      </div>
      {result && (
        <div style={{ marginTop: 12 }}>
          <div className="row-meta" style={{ marginBottom: 8 }}>
            {result.message}
          </div>
          {result.candidates.map((c) => (
            <div className="list-row" key={c.id}>
              <div>
                <strong>{c.title}</strong> <span className="badge">{c.type}</span>{" "}
                <span className="badge">{c.sourceSpan}</span>
                {c.duplicateOfId && (
                  <span className="badge" style={{ marginLeft: 6, background: "#fef3c7", color: "#92400e" }}>
                    Possible duplicate
                  </span>
                )}
                <div className="row-meta">{c.description}</div>
              </div>
              <button
                className="btn-secondary"
                onClick={async () => {
                  const { entry } = await api.createCareer({
                    type: c.type,
                    title: c.title,
                    organization: c.organization,
                    dateRange: c.dateRange,
                    description: c.description,
                    verificationState: "user_attested",
                    evidence: [
                      {
                        id: c.id,
                        kind: "pdf_span",
                        label: `${result.fileName} (${c.sourceSpan})`,
                      },
                    ],
                  });
                  props.onSaved(entry);
                }}
              >
                Save to Library
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RepoScannerPanel(props: {
  connections: AiConnectionView[];
  onSaved: (entry: CareerEntry) => void;
  onError: (msg: string | null) => void;
}) {
  const [repoUrl, setRepoUrl] = useState("");
  const [ref, setRef] = useState("HEAD");
  const [connectionId, setConnectionId] = useState("");
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleScan(e: React.FormEvent) {
    e.preventDefault();
    try {
      props.onError(null);
      setBusy(true);
      const { job: created } = await api.analyzeRepo(
        repoUrl,
        ref || "HEAD",
        connectionId || undefined
      );
      setJob(created);

      let current = created;
      for (let i = 0; i < 25; i++) {
        if (
          current.status === "needs_review" ||
          current.status === "succeeded" ||
          current.status === "failed" ||
          current.status === "cancelled"
        ) {
          break;
        }
        await new Promise((r) => setTimeout(r, 400));
        const polled = await api.getJob(current.id);
        current = polled.job;
        setJob(current);
      }
      if (current.status === "failed") {
        props.onError(current.error || "Repository analysis failed.");
      }
    } catch (err) {
      props.onError(err instanceof Error ? err.message : "Failed to analyze repository");
    } finally {
      setBusy(false);
    }
  }

  const result = job?.result as unknown as RepoAnalyzeResult | undefined;

  return (
    <div className="card">
      <strong style={{ display: "block", marginBottom: 8 }}>
        GitHub Repository Intelligence (SHA-Pinned)
      </strong>
      <form className="form-grid" onSubmit={handleScan}>
        <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 10 }}>
          <input
            className="input"
            placeholder="owner/repo or https://github.com/owner/repo"
            required
            value={repoUrl}
            onChange={(e) => setRepoUrl(e.target.value)}
          />
          <input
            className="input"
            placeholder="Branch or ref (e.g. main)"
            value={ref}
            onChange={(e) => setRef(e.target.value)}
          />
        </div>
        <div className="actions-row">
          <select
            className="select"
            style={{ maxWidth: 320 }}
            value={connectionId}
            onChange={(e) => setConnectionId(e.target.value)}
          >
            <option value="">Local code scanner (no API key)</option>
            {props.connections.map((c) => (
              <option key={c.id} value={c.id}>
                Groq BYOK: {c.label} ({c.defaultModel})
              </option>
            ))}
          </select>
          <button className="btn-primary" type="submit" disabled={busy}>
            {busy ? "Scanning SHA..." : "Analyze Repo"}
          </button>
          {job && (
            <span className="badge">
              {job.status} · {job.substate}
            </span>
          )}
        </div>
      </form>

      {result && (
        <div style={{ marginTop: 16 }}>
          <div className="row-meta" style={{ marginBottom: 10 }}>
            <strong>{result.repoFullName}</strong> · Commit{" "}
            <span className="mono">{result.coverage.commitSha.slice(0, 7)}</span> ·{" "}
            Analyzed {result.coverage.filesAnalyzed} / {result.coverage.totalFilesSeen} files
            {result.coverage.truncated ? " (tree truncated)" : ""}
            {result.coverage.skippedReasons.length > 0
              ? ` · Filtered: ${result.coverage.skippedReasons.join(", ")}`
              : ""}
          </div>

          <div style={{ display: "grid", gap: 8 }}>
            {result.claims.map((claim) => (
              <div className="card" key={claim.id} style={{ marginBottom: 0 }}>
                <div className="page-header" style={{ marginBottom: 6 }}>
                  <div>
                    <strong>{claim.title}</strong>{" "}
                    <span className={`badge ${claim.verified ? "badge-green" : ""}`}>
                      {claim.verified ? "citation verified" : "unverified"}
                    </span>
                  </div>
                  <button
                    className="btn-secondary"
                    onClick={async () => {
                      const { entry } = await api.createCareer({
                        type: "project",
                        title: `${result.repoFullName}: ${claim.title}`,
                        organization: result.repoFullName,
                        dateRange: result.coverage.commitSha.slice(0, 7),
                        description: claim.summary,
                        verificationState: "source_supported",
                        evidence: [
                          {
                            id: claim.id,
                            kind: "github_sha",
                            label: `${claim.citation.path}#L${claim.citation.startLine}-${claim.citation.endLine}`,
                            commitSha: claim.citation.commitSha,
                            path: claim.citation.path,
                            lineRange: `${claim.citation.startLine}-${claim.citation.endLine}`,
                          },
                        ],
                      });
                      props.onSaved(entry);
                    }}
                  >
                    Confirm &amp; Save to Library
                  </button>
                </div>
                <div className="row-meta mono">
                  {claim.citation.path}#L{claim.citation.startLine}-{claim.citation.endLine}
                </div>
                <p style={{ fontSize: 13, marginTop: 4 }}>{claim.summary}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function CareerLibraryView(props: {
  entries: CareerEntry[];
  defaultType: CareerEntryType;
  title: string;
  onCreated: (e: CareerEntry) => void;
  onDeleted: (id: string) => void;
  onError: (msg: string | null) => void;
}) {
  const [type, setType] = useState<CareerEntryType>(props.defaultType);
  const [title, setTitle] = useState("");
  const [organization, setOrganization] = useState("");
  const [dateRange, setDateRange] = useState("");
  const [description, setDescription] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      props.onError(null);
      const { entry } = await api.createCareer({
        type,
        title,
        organization,
        dateRange,
        description,
        verificationState: "user_attested",
        evidence: [],
      });
      props.onCreated(entry);
      setTitle("");
      setOrganization("");
      setDateRange("");
      setDescription("");
    } catch (err) {
      props.onError(
        err instanceof Error ? err.message : "Failed to save entry"
      );
    }
  }

  return (
    <section>
      <div className="page-header">
        <h1 className="page-title">{props.title}</h1>
      </div>

      <form className="card form-grid" onSubmit={handleSubmit}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <select
            className="select"
            value={type}
            onChange={(e) => setType(e.target.value as CareerEntryType)}
          >
            <option value="experience">Experience</option>
            <option value="project">Project</option>
            <option value="education">Education</option>
            <option value="achievement">Achievement</option>
          </select>
          <input
            className="input"
            placeholder="Date range (e.g. 2026)"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
          />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <input
            className="input"
            placeholder="Title / Role"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <input
            className="input"
            placeholder="Organization / Repo"
            value={organization}
            onChange={(e) => setOrganization(e.target.value)}
          />
        </div>
        <textarea
          className="textarea"
          placeholder="Describe what you built or achieved (facts only)..."
          required
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <div>
          <button className="btn-primary" type="submit">
            Add to career library
          </button>
        </div>
      </form>

      {props.entries.map((entry) => (
        <div className="card" key={entry.id}>
          <div className="page-header" style={{ marginBottom: 8 }}>
            <div>
              <strong>{entry.title}</strong>{" "}
              <span className="badge">{entry.type}</span>{" "}
              <span
                className={`badge ${
                  entry.verificationState === "source_supported"
                    ? "badge-green"
                    : ""
                }`}
              >
                {entry.verificationState}
              </span>
            </div>
            <button
              className="btn-text btn-danger"
              onClick={async () => {
                await api.deleteCareer(entry.id);
                props.onDeleted(entry.id);
              }}
            >
              Delete
            </button>
          </div>
          <div className="row-meta" style={{ marginBottom: 6 }}>
            {entry.organization} {entry.dateRange ? `· ${entry.dateRange}` : ""}
          </div>
          <p style={{ fontSize: 14 }}>{entry.description}</p>
        </div>
      ))}
    </section>
  );
}

function ApplicationsView(props: { applications: ApplicationSnapshot[] }) {
  return (
    <section>
      <div className="page-header">
        <h1 className="page-title">Application snapshots</h1>
      </div>
      <div className="list-card">
        {props.applications.map((app) => (
          <div className="list-row" key={app.id}>
            <div>
              <strong>
                {app.company} — {app.roleTitle}
              </strong>{" "}
              <span className="badge">Frozen v{app.resumeVersion}</span>
              <div className="row-meta">
                Resume: {app.resumeSnapshot.title} · Saved{" "}
                {new Date(app.createdAt).toLocaleString()}
              </div>
            </div>
          </div>
        ))}
        {props.applications.length === 0 && (
          <div className="list-row row-meta">
            No frozen applications yet. Open any resume and click "Freeze Snapshot" when you apply.
          </div>
        )}
      </div>
    </section>
  );
}

function AiSettingsView(props: {
  connections: AiConnectionView[];
  models: { id: string; label: string }[];
  catalog: Record<string, { label: string; models: { id: string; label: string }[] }>;
  onSaved: (c: AiConnectionView) => void;
  onUpdated: (c: AiConnectionView) => void;
  onRevoked: (id: string) => void;
  onError: (msg: string | null) => void;
  onNotice: (msg: string | null) => void;
}) {
  const [provider, setProvider] = useState<ProviderId>("groq");
  const [label, setLabel] = useState("My AI Key");
  const [apiKey, setApiKey] = useState("");
  const activeModels = props.catalog[provider]?.models ?? props.models;
  const [model, setModel] = useState("llama-3.3-70b-versatile");

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    try {
      props.onError(null);
      const { connection } = await api.saveConnection({
        provider,
        label,
        apiKey,
        defaultModel: model,
      });
      props.onSaved(connection);
      setApiKey("");
      props.onNotice("Key encrypted with AES-256-GCM and saved.");
    } catch (err) {
      props.onError(err instanceof Error ? err.message : "Failed to save key");
    }
  }

  return (
    <section>
      <div className="page-header">
        <h1 className="page-title">AI settings (BYOK)</h1>
      </div>

      <form className="card form-grid" onSubmit={handleSave}>
        <select
          className="select"
          value={provider}
          onChange={(e) => {
            const p = e.target.value as ProviderId;
            setProvider(p);
            const firstModel = props.catalog[p]?.models[0]?.id;
            if (firstModel) setModel(firstModel);
          }}
        >
          <option value="groq">Groq</option>
          <option value="openai">OpenAI</option>
          <option value="anthropic">Anthropic</option>
          <option value="gemini">Google Gemini</option>
        </select>
        <input
          className="input"
          placeholder="Connection label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <input
          className="input"
          type="password"
          placeholder="Provider API key"
          required
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
        <select
          className="select"
          value={model}
          onChange={(e) => setModel(e.target.value)}
        >
          {activeModels.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <div>
          <button className="btn-primary" type="submit">
            Save encrypted key
          </button>
        </div>
      </form>

      <div className="list-card">
        {props.connections.map((c) => (
          <div className="list-row" key={c.id}>
            <div>
              <strong>{c.label}</strong>{" "}
              <span className="badge">{c.status}</span>
              <div className="row-meta">
                {c.provider} · {c.maskedKey} · {c.defaultModel}
              </div>
            </div>
            <div className="actions-row">
              <button
                className="btn-secondary"
                onClick={async () => {
                  const res = await api.probeConnection(c.id);
                  if (res.connection) props.onUpdated(res.connection);
                  props.onNotice(res.probe.message);
                }}
              >
                Test probe
              </button>
              <button
                className="btn-text btn-danger"
                onClick={async () => {
                  await api.revokeConnection(c.id);
                  props.onRevoked(c.id);
                }}
              >
                Revoke
              </button>
            </div>
          </div>
        ))}
        {props.connections.length === 0 && (
          <div className="list-row row-meta">No BYOK connections saved yet.</div>
        )}
      </div>
    </section>
  );
}
