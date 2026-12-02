import { useState } from "react";
import type {
  AiConnectionView,
  CareerEntry,
  JdTailorResult,
  Job,
  LatexExportResult,
  Resume,
  ResumeSection,
} from "@cavite/contracts";
import { api } from "./api";

interface StructuredItem {
  id: string;
  primary: string;   // Role / Project / Degree / Title
  secondary: string; // Organization / Stack / Institution
  tenure: string;    // Dates / Tenure
  details: string;   // Bullets / What you did
}

const STANDARD_SECTIONS = [
  "Personal details",
  "Professional summary",
  "Social links",
  "Education",
  "Work Experience",
  "Projects",
  "Publications",
  "Certificates",
  "Skills",
  "Relevant Coursework",
  "Achievements",
  "Extra curricular",
] as const;

const FIXED_TOP_SECTIONS = new Set(["Personal details", "Professional summary"]);

function normalizeResumeSections(existing: ResumeSection[]): ResumeSection[] {
  const byLower = new Map<string, ResumeSection>();
  for (const s of existing) {
    byLower.set(s.heading.toLowerCase(), s);
  }

  const findExisting = (name: string): ResumeSection | undefined => {
    const lower = name.toLowerCase();
    if (byLower.has(lower)) return byLower.get(lower);
    if (lower === "professional summary") return byLower.get("summary");
    if (lower === "work experience") return byLower.get("experience");
    return undefined;
  };

  const result: ResumeSection[] = STANDARD_SECTIONS.map((name) => {
    const match = findExisting(name);
    return match
      ? { ...match, heading: name }
      : { id: crypto.randomUUID(), heading: name, content: "", locked: false };
  });

  // Preserve any custom extra sections the user may have added
  const usedIds = new Set(result.map((r) => r.id));
  for (const s of existing) {
    if (!usedIds.has(s.id)) result.push(s);
  }
  return result;
}

function getFieldLabels(heading: string): {
  primary: string;
  secondary: string;
  tenure: string;
  details: string;
} {
  const h = heading.toLowerCase();
  if (h.includes("personal")) {
    return {
      primary: "Full name",
      secondary: "Location (e.g. Bengaluru, IN)",
      tenure: "Email / Phone",
      details: "Portfolio or headline (optional)",
    };
  }
  if (h.includes("social")) {
    return {
      primary: "Platform (e.g. GitHub, LinkedIn, LeetCode)",
      secondary: "Username / Handle",
      tenure: "",
      details: "Profile URL (https://...)",
    };
  }
  if (h.includes("summary")) {
    return {
      primary: "Target role / Headline",
      secondary: "Core focus",
      tenure: "Years of exp",
      details: "2–3 crisp lines summarizing your work",
    };
  }
  if (h.includes("project")) {
    return {
      primary: "Project name",
      secondary: "Tech stack / Repo",
      tenure: "Year / Duration",
      details: "What you built & measurable results",
    };
  }
  if (h.includes("education")) {
    return {
      primary: "Degree / Program",
      secondary: "Institution",
      tenure: "Tenure (e.g. 2023 – 2027)",
      details: "GPA & honors",
    };
  }
  if (h.includes("coursework")) {
    return {
      primary: "Coursework group (e.g. Systems & Core CS)",
      secondary: "Institution",
      tenure: "",
      details: "Operating Systems, Distributed Systems, Databases...",
    };
  }
  if (h.includes("skill")) {
    return {
      primary: "Category (e.g. Languages, Backend)",
      secondary: "Focus",
      tenure: "",
      details: "Comma-separated tools, frameworks & systems",
    };
  }
  if (h.includes("certif")) {
    return {
      primary: "Certificate name",
      secondary: "Issuing organization (e.g. AWS, CNCF)",
      tenure: "Issue date",
      details: "Credential ID or verification URL",
    };
  }
  if (h.includes("publicat")) {
    return {
      primary: "Paper / Article title",
      secondary: "Journal / Conference",
      tenure: "Year",
      details: "Co-authors, DOI link & summary",
    };
  }
  if (h.includes("achievement") || h.includes("curricular")) {
    return {
      primary: "Title / Role",
      secondary: "Organization / Event",
      tenure: "Date / Tenure",
      details: "Impact & details",
    };
  }
  return {
    primary: "Role / Title",
    secondary: "Organization",
    tenure: "Tenure (e.g. May 2026 – Aug 2026)",
    details: "What you did & impact (one bullet per line)",
  };
}

/**
 * Parses section.content into structured items for the UI form,
 * and serializes them back into clean plain text for storage & preview.
 */
function parseItems(content: string): StructuredItem[] {
  const blocks = content
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blocks.length === 0) return [];

  return blocks.map((block, idx) => {
    const lines = block.split("\n");
    const header = lines[0] ?? "";
    const details = lines.slice(1).join("\n").trim();

    // Match "Primary @ Secondary (Tenure)" or "Primary — Secondary (Tenure)"
    const match = header.match(/^(.*?)\s*(?:@|—)\s*(.*?)(?:\s*\(([^)]+)\))?$/);
    if (match) {
      return {
        id: `item-${idx}-${header.slice(0, 8)}`,
        primary: match[1].trim(),
        secondary: match[2].trim(),
        tenure: (match[3] ?? "").trim(),
        details,
      };
    }

    return {
      id: `item-${idx}`,
      primary: header,
      secondary: "",
      tenure: "",
      details,
    };
  });
}

interface PersonalDetailsData {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  location: string;
}

function parsePersonalDetails(content: string): PersonalDetailsData {
  const data: PersonalDetailsData = {
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    location: "",
  };
  for (const line of content.split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (key === "first name") data.firstName = val;
    else if (key === "last name") data.lastName = val;
    else if (key === "email") data.email = val;
    else if (key === "phone") data.phone = val;
    else if (key === "location") data.location = val;
  }
  return data;
}

function serializePersonalDetails(d: PersonalDetailsData): string {
  const lines = [
    d.firstName ? `First name: ${d.firstName}` : "",
    d.lastName ? `Last name: ${d.lastName}` : "",
    d.email ? `Email: ${d.email}` : "",
    d.phone ? `Phone: ${d.phone}` : "",
    d.location ? `Location: ${d.location}` : "",
  ].filter(Boolean);
  return lines.join("\n");
}

function serializeItems(items: StructuredItem[]): string {
  return items
    .map((it) => {
      const headParts = [it.primary.trim()];
      if (it.secondary.trim()) headParts.push(`@ ${it.secondary.trim()}`);
      if (it.tenure.trim()) headParts.push(`(${it.tenure.trim()})`);
      const head = headParts.filter(Boolean).join(" ");
      return it.details.trim() ? `${head}\n${it.details.trim()}` : head;
    })
    .filter(Boolean)
    .join("\n\n");
}

export function ResumeBuilder(props: {
  resume: Resume;
  entries: CareerEntry[];
  connections: AiConnectionView[];
  onBack: () => void;
  onUpdated: (r: Resume) => void;
  onError: (msg: string | null) => void;
  onNotice: (msg: string | null) => void;
}) {
  const [title, setTitle] = useState(props.resume.title);
  const [mode, setMode] = useState<"visual" | "latex">(props.resume.sourceMode);
  const [sections, setSections] = useState<ResumeSection[]>(() =>
    normalizeResumeSections(props.resume.sections)
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [latexSource, setLatexSource] = useState(props.resume.latexSource);
  const [drawer, setDrawer] = useState<"none" | "tailor" | "history" | "library">("none");

  const [jdText, setJdText] = useState("");
  const [connectionId, setConnectionId] = useState("");
  const [tailorJob, setTailorJob] = useState<Job | null>(null);
  const [tailorBusy, setTailorBusy] = useState(false);
  const [exportInfo, setExportInfo] = useState<LatexExportResult | null>(null);

  function updateSectionItems(secIdx: number, nextItems: StructuredItem[]) {
    const next = [...sections];
    next[secIdx] = { ...next[secIdx], content: serializeItems(nextItems) };
    setSections(next);
  }

  function addItemToSection(secIdx: number) {
    const current = parseItems(sections[secIdx].content);
    updateSectionItems(secIdx, [
      ...current,
      {
        id: crypto.randomUUID(),
        primary: "",
        secondary: "",
        tenure: "",
        details: "",
      },
    ]);
  }

  function handleDragEnter(targetIdx: number) {
    if (dragIdx === null || dragIdx === targetIdx) return;
    if (
      FIXED_TOP_SECTIONS.has(sections[dragIdx].heading) ||
      FIXED_TOP_SECTIONS.has(sections[targetIdx].heading)
    ) {
      return;
    }
    const next = [...sections];
    const [moved] = next.splice(dragIdx, 1);
    next.splice(targetIdx, 0, moved);
    setSections(next);
    setDragIdx(targetIdx);
  }

  function buildLatexFromUi(): string {
    const nonEmpty = sections.filter((s) => s.content.trim().length > 0);
    const body = nonEmpty
      .map((s) => {
        const items = s.content
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .map((l) => `  \\item ${l.replace(/^[•\-*]\s*/, "")}`)
          .join("\n");
        return `\\subsection*{${s.heading}}\n\\begin{itemize}[noitemsep, topsep=2pt, leftmargin=*]\n${items}\n\\end{itemize}`;
      })
      .join("\n\n");

    return `\\documentclass[10pt,a4paper]{article}\n\\usepackage[margin=0.5in]{geometry}\n\\usepackage{enumitem}\n\\begin{document}\n\n\\section*{${title}}\n\n${body}\n\n\\end{document}\n`;
  }

  function syncLatexFromUi() {
    setLatexSource(buildLatexFromUi());
    props.onNotice("Synced LaTeX source from UI sections.");
  }

  function handleSwitchMode(nextMode: "visual" | "latex") {
    if (nextMode === mode) return;
    if (nextMode === "latex") {
      setLatexSource(buildLatexFromUi());
      setMode("latex");
      return;
    }

    // Switching LaTeX -> UI: sync parsed LaTeX sections back into the UI accordion
    const parsed = parseLatexForPreview(latexSource);
    if (parsed.docTitle) setTitle(parsed.docTitle);
    if (parsed.sections.length > 0) {
      const prevLockByHeading = new Map(
        sections.map((s) => [s.heading.toLowerCase(), s.locked])
      );
      const merged = parsed.sections.map((ps) => ({
        ...ps,
        locked: prevLockByHeading.get(ps.heading.toLowerCase()) ?? false,
      }));
      setSections(normalizeResumeSections(merged));
    }
    setMode("visual");
  }

  async function handleSave() {
    try {
      props.onError(null);
      const { resume } = await api.updateResume(props.resume.id, {
        title,
        sourceMode: mode,
        sections,
        latexSource,
        expectedRevision: props.resume.revision,
      });
      props.onUpdated(resume);
      props.onNotice(`Saved revision ${resume.revision}.`);
    } catch (err) {
      props.onError(err instanceof Error ? err.message : "Save failed");
    }
  }

  async function handleExport() {
    try {
      props.onError(null);
      const { export: res } = await api.exportResume(props.resume.id);
      setExportInfo(res);

      const texBlob = new Blob([res.texSource], { type: "application/x-tex" });
      const texUrl = URL.createObjectURL(texBlob);
      const a = document.createElement("a");
      a.href = texUrl;
      a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.tex`;
      a.click();
      URL.revokeObjectURL(texUrl);

      if (res.compiledPdfBase64) {
        const bytes = Uint8Array.from(atob(res.compiledPdfBase64), (c) => c.charCodeAt(0));
        const pdfBlob = new Blob([bytes], { type: "application/pdf" });
        const pdfUrl = URL.createObjectURL(pdfBlob);
        const p = document.createElement("a");
        p.href = pdfUrl;
        p.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`;
        p.click();
        URL.revokeObjectURL(pdfUrl);
      }
      props.onNotice(
        res.compiledPdfBase64
          ? "Downloaded standalone .tex and compiled PDF."
          : "Downloaded standalone .tex."
      );
    } catch (err) {
      props.onError(err instanceof Error ? err.message : "Export failed");
    }
  }

  async function handleRunTailor() {
    if (jdText.trim().length < 20) {
      props.onError("Paste at least 20 characters of a Job Description.");
      return;
    }
    try {
      props.onError(null);
      setTailorBusy(true);
      const { job } = await api.startTailor(
        props.resume.id,
        jdText,
        connectionId || undefined
      );
      setTailorJob(job);
      let current = job;
      for (let i = 0; i < 20; i++) {
        if (
          current.status === "needs_review" ||
          current.status === "succeeded" ||
          current.status === "failed"
        ) {
          break;
        }
        await new Promise((r) => setTimeout(r, 350));
        current = (await api.getJob(current.id)).job;
        setTailorJob(current);
      }
    } catch (err) {
      props.onError(err instanceof Error ? err.message : "Tailoring failed");
    } finally {
      setTailorBusy(false);
    }
  }

  const parsedLatex = parseLatexForPreview(latexSource);
  const lineCount = Math.max(1, latexSource.split("\n").length);

  return (
    <div className="rb-shell">
      {/* Top Studio Bar */}
      <header className="rb-topbar">
        <div className="rb-topbar-left">
          <button className="btn-secondary" onClick={props.onBack}>
            ← Resumes
          </button>
          <input
            className="rb-title-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <span className="badge">Rev {props.resume.revision}</span>
        </div>

        <div className="mode-toggler" role="tablist" aria-label="Builder mode">
          <button
            className={`mode-toggle-btn ${mode === "visual" ? "active" : ""}`}
            onClick={() => handleSwitchMode("visual")}
          >
            UI
          </button>
          <button
            className={`mode-toggle-btn ${mode === "latex" ? "active" : ""}`}
            onClick={() => handleSwitchMode("latex")}
          >
            LaTeX
          </button>
        </div>

        <div className="rb-topbar-right">
          <button
            className="btn-secondary"
            onClick={() => setDrawer(drawer === "library" ? "none" : "library")}
          >
            Library
          </button>
          <button
            className="btn-secondary"
            onClick={() => setDrawer(drawer === "tailor" ? "none" : "tailor")}
          >
            Tailor JD
          </button>
          <button
            className="btn-secondary"
            onClick={() => setDrawer(drawer === "history" ? "none" : "history")}
          >
            History ({props.resume.versions.length})
          </button>
          <button className="btn-secondary" onClick={handleExport}>
            Export
          </button>
          <button className="btn-primary" onClick={handleSave}>
            Save
          </button>
        </div>
      </header>

      {/* Optional Slide-Down Drawer for Library / Tailor / History */}
      {drawer !== "none" && (
        <div className="rb-drawer">
          {drawer === "library" && (
            <div>
              <div className="row-meta" style={{ marginBottom: 8 }}>
                <strong>Insert from Career Library</strong>
              </div>
              <div className="preset-bar" style={{ marginBottom: 0 }}>
                {props.entries.map((e) => (
                  <button
                    key={e.id}
                    className="preset-chip"
                    onClick={() => {
                      setSections((prev) => [
                        ...prev,
                        {
                          id: crypto.randomUUID(),
                          heading: e.type === "project" ? "Projects" : "Experience",
                          content: `${e.title} @ ${e.organization} (${e.dateRange})\n• ${e.description}`,
                          locked: false,
                          sourceEntryId: e.id,
                        },
                      ]);
                      setDrawer("none");
                    }}
                  >
                    + {e.title}
                  </button>
                ))}
              </div>
            </div>
          )}

          {drawer === "history" && (
            <div>
              <strong style={{ fontSize: 13 }}>Immutable Version History</strong>
              <div style={{ marginTop: 8 }}>
                {props.resume.versions.map((v) => (
                  <div className="list-row" key={v.version} style={{ padding: "8px 0" }}>
                    <span className="row-meta">
                      <strong>v{v.version}</strong> ({v.mode}) · {v.note} ·{" "}
                      {new Date(v.createdAt).toLocaleString()}
                    </span>
                    <button
                      className="btn-secondary"
                      onClick={async () => {
                        const { resume } = await api.restoreResume(props.resume.id, v.version);
                        props.onUpdated(resume);
                        setTitle(resume.title);
                        setMode(resume.sourceMode);
                        setSections(resume.sections);
                        setLatexSource(resume.latexSource);
                        setDrawer("none");
                        props.onNotice(`Restored v${v.version} into new revision ${resume.revision}.`);
                      }}
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {drawer === "tailor" && (
            <div className="form-grid">
              <strong style={{ fontSize: 13 }}>JD Tailoring Agent</strong>
              <textarea
                className="textarea"
                placeholder="Paste Job Description..."
                value={jdText}
                onChange={(e) => setJdText(e.target.value)}
              />
              <div className="actions-row">
                <select
                  className="select"
                  style={{ maxWidth: 280 }}
                  value={connectionId}
                  onChange={(e) => setConnectionId(e.target.value)}
                >
                  <option value="">Local heuristic matcher</option>
                  {props.connections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.provider}: {c.label}
                    </option>
                  ))}
                </select>
                <button className="btn-primary" disabled={tailorBusy} onClick={handleRunTailor}>
                  {tailorBusy ? "Running..." : "Run Agent"}
                </button>
                {tailorJob && <span className="badge">{tailorJob.status}</span>}
              </div>
              {tailorJob?.result && (() => {
                const res = tailorJob.result as unknown as JdTailorResult;
                return (
                  <div className="form-grid">
                    {res.suggestions.map((sug) => (
                      <div className="card" key={sug.id} style={{ marginBottom: 0 }}>
                        <div className="page-header" style={{ marginBottom: 6 }}>
                          <strong>{sug.sectionHeading}</strong>
                          <button
                            className="btn-primary"
                            onClick={() => {
                              setSections((prev) =>
                                prev.map((s) =>
                                  s.id === sug.sectionId && !s.locked
                                    ? { ...s, content: sug.after }
                                    : s
                                )
                              );
                              props.onNotice("Applied suggestion. Click Save to commit.");
                            }}
                          >
                            Accept
                          </button>
                        </div>
                        <div className="row-meta">{sug.rationale}</div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {exportInfo && (
        <div className="rb-drawer" style={{ padding: "8px 20px" }}>
          <span className="row-meta">
            Exported .tex · Compiler: {exportInfo.compilerAvailable ? "Available" : "Local TeX Live not installed"} ·
            Extractable chars: {exportInfo.popplerChecks.extractableTextChars}
          </span>
        </div>
      )}

      {/* ZERO-GAP SPLIT PANE: Left Editor | Right Compiled Resume */}
      <div className="rb-split">
        {/* LEFT PANE */}
        <div className="rb-left-pane">
          {mode === "visual" ? (
            <div className="rb-ui-scroll">
              <div className="rb-accordion-list">
                {sections.map((sec, secIdx) => {
                  const isFixed = FIXED_TOP_SECTIONS.has(sec.heading);
                  const isOpen = expandedId === sec.id;
                  const items = parseItems(sec.content);
                  const labels = getFieldLabels(sec.heading);
                  const hasContent = sec.content.trim().length > 0;
                  const statusLabel = !hasContent
                    ? ""
                    : sec.heading === "Personal details" || sec.heading === "Professional summary"
                      ? "Filled"
                      : `${items.length} ${items.length === 1 ? "item" : "items"}`;

                  return (
                    <div
                      key={sec.id}
                      className={`rb-acc-card ${isOpen ? "open" : ""} ${
                        dragIdx === secIdx ? "dragging" : ""
                      }`}
                      draggable={!isFixed && !isOpen}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        setDragIdx(secIdx);
                      }}
                      onDragEnter={(e) => {
                        e.preventDefault();
                        handleDragEnter(secIdx);
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDragEnd={() => setDragIdx(null)}
                    >
                      <button
                        type="button"
                        className="rb-acc-header"
                        onClick={() => setExpandedId(isOpen ? null : sec.id)}
                      >
                        <span className="rb-acc-left">
                          {!isFixed && (
                            <span className="rb-grip" aria-hidden="true">
                              ⋮⋮
                            </span>
                          )}
                          <span className="rb-acc-title">{sec.heading}</span>
                          {sec.locked && (
                            <span className="badge" style={{ fontSize: 10 }}>
                              Locked
                            </span>
                          )}
                        </span>
                        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          {statusLabel && (
                            <span className="rb-acc-count">{statusLabel}</span>
                          )}
                          <span className={`rb-chevron ${isOpen ? "rotated" : ""}`}>
                            ⌄
                          </span>
                        </span>
                      </button>

                      {isOpen && sec.heading === "Personal details" ? (() => {
                        const pd = parsePersonalDetails(sec.content);
                        const updatePd = (patch: Partial<PersonalDetailsData>) => {
                          const next = [...sections];
                          next[secIdx] = {
                            ...sec,
                            content: serializePersonalDetails({ ...pd, ...patch }),
                          };
                          setSections(next);
                        };
                        return (
                          <div className="rb-acc-body" style={{ paddingTop: 14 }}>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                              <div>
                                <div className="row-meta" style={{ marginBottom: 4 }}>First name</div>
                                <input
                                  className="input"
                                  placeholder="First name"
                                  value={pd.firstName}
                                  onChange={(e) => updatePd({ firstName: e.target.value })}
                                />
                              </div>
                              <div>
                                <div className="row-meta" style={{ marginBottom: 4 }}>Last name</div>
                                <input
                                  className="input"
                                  placeholder="Last name"
                                  value={pd.lastName}
                                  onChange={(e) => updatePd({ lastName: e.target.value })}
                                />
                              </div>
                            </div>
                            <div style={{ marginTop: 12 }}>
                              <div className="row-meta" style={{ marginBottom: 4 }}>Email</div>
                              <input
                                className="input"
                                type="email"
                                placeholder="you@example.com"
                                value={pd.email}
                                onChange={(e) => updatePd({ email: e.target.value })}
                              />
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 }}>
                              <div>
                                <div className="row-meta" style={{ marginBottom: 4 }}>Phone</div>
                                <input
                                  className="input"
                                  placeholder="+91..."
                                  value={pd.phone}
                                  onChange={(e) => updatePd({ phone: e.target.value })}
                                />
                              </div>
                              <div>
                                <div className="row-meta" style={{ marginBottom: 4 }}>Location</div>
                                <input
                                  className="input"
                                  placeholder="City, Country"
                                  value={pd.location}
                                  onChange={(e) => updatePd({ location: e.target.value })}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })() : isOpen && sec.heading === "Professional summary" ? (() => {
                        const applyFormat = (prefix: string, suffix = "") => {
                          const next = [...sections];
                          next[secIdx] = {
                            ...sec,
                            content: `${sec.content}${sec.content && !sec.content.endsWith("\n") ? " " : ""}${prefix}${suffix}`,
                          };
                          setSections(next);
                        };
                        return (
                          <div className="rb-acc-body" style={{ paddingTop: 12 }}>
                            <div className="rb-rich-panel">
                              <div className="row-meta" style={{ marginBottom: 8, fontWeight: 500, color: "#374151" }}>
                                Professional summary *
                              </div>
                              <div className="rb-richbox">
                                <div className="rb-richtoolbar">
                                  <button type="button" className="rb-richbtn" title="Bold" onClick={() => applyFormat("**bold**")}>
                                    <strong>B</strong>
                                  </button>
                                  <button type="button" className="rb-richbtn" title="Italic" onClick={() => applyFormat("*italic*")}>
                                    <em>I</em>
                                  </button>
                                  <button type="button" className="rb-richbtn" title="Bullet list" onClick={() => applyFormat("\n• ")}>
                                    •≡
                                  </button>
                                  <button type="button" className="rb-richbtn" title="Numbered list" onClick={() => applyFormat("\n1. ")}>
                                    1≡
                                  </button>
                                  <button type="button" className="rb-richbtn" title="Link" onClick={() => applyFormat("[text](https://)")}>
                                    🔗
                                  </button>
                                </div>
                                <textarea
                                  className="rb-richtextarea"
                                  placeholder="Two or three lines on who you are and what you want to build."
                                  value={sec.content}
                                  onChange={(e) => {
                                    const next = [...sections];
                                    next[secIdx] = { ...sec, content: e.target.value };
                                    setSections(next);
                                  }}
                                />
                              </div>
                              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
                                <button type="button" className="rb-save-dark" onClick={handleSave}>
                                  Save
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })() : isOpen && (
                        <div className="rb-acc-body">
                          <div className="rb-acc-toolbar">
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => addItemToSection(secIdx)}
                            >
                              + Add {sec.heading.toLowerCase()}
                            </button>
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => {
                                const next = [...sections];
                                next[secIdx] = { ...sec, locked: !sec.locked };
                                setSections(next);
                              }}
                            >
                              {sec.locked ? "Locked" : "Unlocked"}
                            </button>
                          </div>

                          {items.length === 0 ? (
                            <div className="row-meta" style={{ padding: "6px 0" }}>
                              No entries yet. Click "+ Add" above to fill this section.
                            </div>
                          ) : (
                            <div className="rb-items-stack">
                              {items.map((item, itemIdx) => (
                                <div className="rb-item-box" key={item.id}>
                                  <div className="rb-item-row">
                                    <input
                                      className="input"
                                      placeholder={labels.primary}
                                      value={item.primary}
                                      onChange={(e) => {
                                        const next = [...items];
                                        next[itemIdx] = { ...item, primary: e.target.value };
                                        updateSectionItems(secIdx, next);
                                      }}
                                    />
                                    <input
                                      className="input"
                                      placeholder={labels.secondary}
                                      value={item.secondary}
                                      onChange={(e) => {
                                        const next = [...items];
                                        next[itemIdx] = { ...item, secondary: e.target.value };
                                        updateSectionItems(secIdx, next);
                                      }}
                                    />
                                    {labels.tenure && (
                                      <input
                                        className="input"
                                        placeholder={labels.tenure}
                                        value={item.tenure}
                                        onChange={(e) => {
                                          const next = [...items];
                                          next[itemIdx] = { ...item, tenure: e.target.value };
                                          updateSectionItems(secIdx, next);
                                        }}
                                      />
                                    )}
                                  </div>
                                  <textarea
                                    className="textarea"
                                    style={{ minHeight: 72, marginTop: 8 }}
                                    placeholder={labels.details}
                                    value={item.details}
                                    onChange={(e) => {
                                      const next = [...items];
                                      next[itemIdx] = { ...item, details: e.target.value };
                                      updateSectionItems(secIdx, next);
                                    }}
                                  />
                                  <div style={{ textAlign: "right", marginTop: 4 }}>
                                    <button
                                      type="button"
                                      className="btn-text btn-danger"
                                      style={{ fontSize: 12 }}
                                      onClick={() =>
                                        updateSectionItems(
                                          secIdx,
                                          items.filter((_, i) => i !== itemIdx)
                                        )
                                      }
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* LIGHT-THEMED OVERLEAF-STYLE LATEX EDITOR */
            <div className="latex-ide-light">
              <div className="latex-ide-light-bar">
                <span>main.tex</span>
                <button className="btn-secondary" onClick={syncLatexFromUi}>
                  Sync from UI
                </button>
              </div>
              <div className="latex-ide-light-body">
                <div className="latex-gutter-light" aria-hidden="true">
                  {Array.from({ length: lineCount }, (_, i) => (
                    <div key={i}>{i + 1}</div>
                  ))}
                </div>
                <textarea
                  className="latex-textarea-light"
                  spellCheck={false}
                  value={latexSource}
                  onChange={(e) => setLatexSource(e.target.value)}
                />
              </div>
            </div>
          )}
        </div>

        {/* RIGHT PANE: COMPILED 1-PAGE RESUME */}
        <div className="rb-right-pane">
          <div className="resume-page-bar">
            <span>Compiled 1-Page Preview ({mode === "visual" ? "UI" : "LaTeX"})</span>
            <span>A4 · 10pt Serif · 1 Page Fit</span>
          </div>
          <div className="resume-paper">
            {renderCompiledResume(
              mode === "latex" ? parsedLatex.docTitle || title : title,
              mode === "latex" ? parsedLatex.sections : sections
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function renderCompiledResume(fallbackTitle: string, list: ResumeSection[]) {
  const nonEmpty = list.filter((s) => s.content.trim().length > 0);
  const personalSec = nonEmpty.find((s) =>
    s.heading.toLowerCase().includes("personal")
  );
  const socialSec = nonEmpty.find((s) =>
    s.heading.toLowerCase().includes("social")
  );
  const bodySections = nonEmpty.filter(
    (s) => s !== personalSec && s !== socialSec
  );

  const pd = personalSec ? parsePersonalDetails(personalSec.content) : null;
  const fullName = [pd?.firstName, pd?.lastName].filter(Boolean).join(" ").trim();
  const socialItems = socialSec ? parseItems(socialSec.content) : [];

  return (
    <>
      <div className="resume-paper-header">
        <div className="resume-paper-name">{fullName || fallbackTitle}</div>
        {pd?.phone && (
          <div className="resume-paper-contact">
            <strong>Phone:</strong> {pd.phone}
            {pd.location ? ` · ${pd.location}` : ""}
          </div>
        )}
        {!pd?.phone && pd?.location && (
          <div className="resume-paper-contact">{pd.location}</div>
        )}
        {pd?.email && (
          <div className="resume-paper-contact">
            <strong>Email:</strong> {pd.email}
          </div>
        )}
        {socialItems.length > 0 && (
          <div className="resume-paper-contact">
            {socialItems
              .map((s) => s.primary || s.details)
              .filter(Boolean)
              .join(" • ")}
          </div>
        )}
      </div>

      {bodySections.map((sec) => {
        const items = parseItems(sec.content);
        return (
          <div className="resume-paper-section" key={sec.id}>
            <h4>{sec.heading}</h4>
            {items.length > 0 ? (
              items.map((it) => (
                <div className="resume-entry" key={it.id}>
                  <div className="resume-entry-top">
                    <strong>{it.primary}</strong>
                    {it.tenure && <span>{it.tenure}</span>}
                  </div>
                  {it.secondary && (
                    <div className="resume-entry-sub">
                      <span>{it.secondary}</span>
                    </div>
                  )}
                  {it.details && (
                    <div className="resume-paper-body">
                      {renderInlineFormatting(it.details)}
                    </div>
                  )}
                </div>
              ))
            ) : (
              <div className="resume-paper-body">
                {renderInlineFormatting(sec.content)}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

function renderInlineFormatting(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={i}>{part.slice(1, -1)}</em>;
    }
    return <span key={i}>{part}</span>;
  });
}

function parseLatexForPreview(tex: string): {
  docTitle: string;
  sections: ResumeSection[];
} {
  const titleMatch = tex.match(/\\section\*\{([^}]*)\}/);
  const docTitle = titleMatch ? titleMatch[1] : "";
  const sections: ResumeSection[] = [];
  const subRegex = /\\subsection\*\{([^}]*)\}([\s\S]*?)(?=\\subsection\*\{|\\end\{document\}|$)/g;
  let m: RegExpExecArray | null;
  let idx = 0;

  while ((m = subRegex.exec(tex)) !== null) {
    const heading = m[1].trim();
    const rawBody = m[2]
      .replace(/\\begin\{itemize\}(\[[^\]]*\])?/g, "")
      .replace(/\\end\{itemize\}/g, "")
      .replace(/\\item\s*/g, "• ")
      .replace(/\\textbf\{([^}]*)\}/g, "$1")
      .replace(/\\hfill/g, " — ")
      .replace(/---/g, "—")
      .replace(/--/g, "–")
      .replace(/\\([&%$#_{}])/g, "$1")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .join("\n");

    sections.push({
      id: `tex-sec-${idx++}`,
      heading,
      content: rawBody,
      locked: false,
    });
  }

  return { docTitle, sections };
}
