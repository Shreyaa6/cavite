import React, { useState } from "react";

export function LandingPage({
  onLaunch,
}: {
  onLaunch: () => void;
}) {
  const onExploreDemo = onLaunch;
  const onSignIn = onLaunch;
  const [activeStack, setActiveStack] = useState<"backend" | "fullstack" | "data">("backend");

  const stackDetails = {
    backend: {
      title: "Backend & Distributed Systems",
      desc: "Go, Kafka, PostgreSQL, Redis, Kubernetes. Proven throughput, concurrency, and database migrations extracted directly from source code.",
      tags: ["Go", "Kafka", "PostgreSQL", "Redis", "Distributed Systems", "gRPC"],
    },
    fullstack: {
      title: "Full-Stack & Cloud Architecture",
      desc: "TypeScript, React, Next.js, Node.js, AWS, Docker. UI performance, state architectures, and cloud deployments grounded in real PRs.",
      tags: ["TypeScript", "React", "Node.js", "Docker", "AWS", "GraphQL"],
    },
    data: {
      title: "AI Systems & Data Engineering",
      desc: "Python, PyTorch, Ray, Spark, Vector DBs. Training pipelines, model evaluation, and ETL throughput confirmed with benchmark proof.",
      tags: ["Python", "PyTorch", "Spark", "Vector DB", "ETL", "Llama 3"],
    },
  };

  return (
    <div className="bm-page">
      {/* 1. Clean Light Navigation Bar */}
      <header className="bm-nav-wrapper">
        <div className="bm-container">
          <nav className="bm-nav">
            <a href="#" className="bm-brand">
              <img
                src="/hero-archive-box.png"
                alt="CurateMyCV logo"
                className="bm-brand-logo"
              />
              <div className="bm-brand-text">
                <span>curatemycv</span>
                <span className="bm-parent-tag">by cavite.in</span>
              </div>
            </a>

            <div className="bm-nav-links">
              <a href="#suite">Solutions</a>
              <a href="#truth">Engineering</a>
              <a href="#results">Results</a>
              <a href="#workflow">Pipeline</a>
            </div>

            <div className="bm-nav-actions">
              <button className="bm-btn-dark" onClick={onExploreDemo}>
                Explore <span aria-hidden="true">↗</span>
              </button>
            </div>
          </nav>
        </div>
      </header>

      {/* 2. Light Theme Hero Section (Split: Left Text, Right Big Image in Glass Card) */}
      <section className="bm-hero-section">
        <div className="bm-container">
          <div className="bm-hero-glass-card">
            <div className="bm-hero-grid">
              <div className="bm-hero-left">
                <h1 className="bm-hero-title">
                  One archive. Every resume.
                </h1>

                <p className="bm-hero-subtitle">
                  Store your real work once. Tailor for any role.
                </p>

                <div className="bm-hero-buttons">
                  <button className="bm-btn-dark bm-btn-hero" onClick={onExploreDemo}>
                    <span>Explore</span>
                    <span className="bm-btn-arrow-circle" aria-hidden="true">↗</span>
                  </button>
                </div>
              </div>

              <div className="bm-hero-right">
                <div className="bm-hero-img-wrap">
                  <img
                    src="/hero-archive-box.png"
                    alt="Complete Career Archive Box"
                    className="bm-hero-img"
                    width="480"
                    height="480"
                    loading="eager"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. "Start with the work you need done." (Light Canvas + 6 Bento Cards) */}
      <section className="bm-suite-section" id="suite">
        <div className="bm-container">
          <div className="bm-section-top">
            <div>
              <h2 className="bm-section-heading">Built for the work you ship.</h2>
              <p className="bm-section-subhead">Turn real engineering into sharp, role-specific resumes.</p>
            </div>
            <button className="bm-btn-outline" onClick={onExploreDemo}>
              Open Workspace ↗
            </button>
          </div>

          <div className="bm-suite-grid">
            {/* Card 1 */}
            <div className="bm-suite-card card-blue" onClick={onExploreDemo}>
              <div className="bm-tile-media">
                <img src="/tiles/repo-engine.jpg" alt="" loading="lazy" />
              </div>
              <div className="bm-tile-body">
                <div>
                  <h3 className="bm-card-title">Repository Engine</h3>
                  <p className="bm-card-desc">
                    Scans pinned commit SHAs and tests to cite real code, not stale READMEs.
                  </p>
                </div>
                <div className="bm-card-link">
                  Explore Engine <span>→</span>
                </div>
              </div>
            </div>

            {/* Card 2 */}
            <div className="bm-suite-card card-purple" onClick={onExploreDemo}>
              <div className="bm-tile-media">
                <img src="/tiles/career-library.jpg" alt="" loading="lazy" />
              </div>
              <div className="bm-tile-body">
                <div>
                  <h3 className="bm-card-title">Career Library</h3>
                  <p className="bm-card-desc">
                    Store roles, projects, and metrics once. Reuse the exact subset any job needs.
                  </p>
                </div>
                <div className="bm-card-link">
                  Explore Library <span>→</span>
                </div>
              </div>
            </div>

            {/* Card 3 */}
            <div className="bm-suite-card card-emerald" onClick={onExploreDemo}>
              <div className="bm-tile-media">
                <img src="/tiles/role-tailoring.jpg" alt="" loading="lazy" />
              </div>
              <div className="bm-tile-body">
                <div>
                  <h3 className="bm-card-title">Role Tailoring</h3>
                  <p className="bm-card-desc">
                    Paste a JD. Map requirements to verified evidence with side-by-side diffs.
                  </p>
                </div>
                <div className="bm-card-link">
                  Explore Tailoring <span>→</span>
                </div>
              </div>
            </div>

            {/* Card 4 */}
            <div className="bm-suite-card card-indigo" onClick={onExploreDemo}>
              <div className="bm-tile-media">
                <img src="/tiles/inference-vault.jpg" alt="" loading="lazy" />
              </div>
              <div className="bm-tile-body">
                <div>
                  <h3 className="bm-card-title">Inference Vault</h3>
                  <p className="bm-card-desc">
                    Bring your own Groq or OpenAI key. AES-256 encrypted, zero data retention.
                  </p>
                </div>
                <div className="bm-card-link">
                  Explore Vault <span>→</span>
                </div>
              </div>
            </div>

            {/* Card 5 */}
            <div className="bm-suite-card card-amber" onClick={onExploreDemo}>
              <div className="bm-tile-media">
                <img src="/tiles/profile-sync.jpg" alt="" loading="lazy" />
              </div>
              <div className="bm-tile-body">
                <div>
                  <h3 className="bm-card-title">Profile Sync</h3>
                  <p className="bm-card-desc">
                    Pull verified LeetCode ranks, contest ratings, and GitHub stats automatically.
                  </p>
                </div>
                <div className="bm-card-link">
                  Explore Sync <span>→</span>
                </div>
              </div>
            </div>

            {/* Card 6 */}
            <div className="bm-suite-card card-sage" onClick={onExploreDemo}>
              <div className="bm-tile-media">
                <img src="/tiles/latex-docs.jpg" alt="" loading="lazy" />
              </div>
              <div className="bm-tile-body">
                <div>
                  <h3 className="bm-card-title">LaTeX Documents</h3>
                  <p className="bm-card-desc">
                    Export standalone .tex and crisp PDFs checked for clean text extraction.
                  </p>
                </div>
                <div className="bm-card-link">
                  Explore Documents <span>→</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. "Built for the enterprise." (Deep Contrast Block from Screenshot) */}
      <section className="bm-enterprise-section" id="truth">
        <div className="bm-container">
          <div className="bm-enterprise-grid">
            <div className="bm-enterprise-left">
              <h2>Truth before polish.</h2>
              <p>
                Candidate-controlled, auditable, and private by default.
              </p>
            </div>

            <div className="bm-enterprise-rows">
              <div className="bm-feature-row">
                <div className="bm-row-num">01</div>
                <div>
                  <h4 className="bm-row-title">Pinned Commit SHAs</h4>
                  <p className="bm-row-desc">
                    Citations lock to immutable commit SHAs. File paths and line ranges never drift.
                  </p>
                </div>
              </div>

              <div className="bm-feature-row">
                <div className="bm-row-num">02</div>
                <div>
                  <h4 className="bm-row-title">Zero Hallucinations</h4>
                  <p className="bm-row-desc">
                    Never invents metrics or ownership. Missing numbers become direct questions for you.
                  </p>
                </div>
              </div>

              <div className="bm-feature-row">
                <div className="bm-row-num">03</div>
                <div>
                  <h4 className="bm-row-title">AES-256-GCM Vault</h4>
                  <p className="bm-row-desc">
                    Keys stay encrypted server-side, decrypted only in memory, and never touch the browser.
                  </p>
                </div>
              </div>

              <div className="bm-feature-row">
                <div className="bm-row-num">04</div>
                <div>
                  <h4 className="bm-row-title">Poppler PDF Checks</h4>
                  <p className="bm-row-desc">
                    Real text-extraction and layout checks on every build—no fake ATS scores.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. "Results that move the business / your career." (Light Section) */}
      <section className="bm-results-section" id="results">
        <div className="bm-container">
          <h2 className="bm-section-heading">Proof over buzzwords.</h2>
          <p className="bm-section-subhead">What changes when every bullet is backed by evidence.</p>

          <div className="bm-results-bento">
            <div className="bm-result-card bm-result-featured result-bronze">
              <div className="bm-result-chip">Verification Standard</div>
              <div>
                <div className="bm-result-metric bm-metric-xl">100%</div>
                <p className="bm-result-desc">
                  <b>Traceable Claims.</b> Every bullet links to a file, line range, commit SHA, or confirmed metric.
                </p>
                <div className="bm-result-proof">pkg/cache/lru.go#L32-85 · sha:a1b2c3d</div>
              </div>
            </div>

            <div className="bm-results-subgrid">
              <div className="bm-result-card result-copper">
                <div className="bm-result-metric">&lt; 1s</div>
                <p className="bm-result-desc">
                  <b>Instant Tailoring.</b> Fast diff generation via Groq Llama 3 at 300+ tokens/sec.
                </p>
              </div>

              <div className="bm-result-card result-cyan">
                <div className="bm-result-metric">0</div>
                <p className="bm-result-desc">
                  <b>Silent Overwrites.</b> Immutable version history—restores never erase newer edits.
                </p>
              </div>

              <div className="bm-result-card result-sage">
                <div className="bm-result-metric bm-metric-sm">AES-256</div>
                <p className="bm-result-desc">
                  <b>Zero Key Leaks.</b> GCM-encrypted BYOK vault. Keys stay server-side, never in browser storage.
                </p>
              </div>

              <div className="bm-result-card result-indigo">
                <div className="bm-result-metric bm-metric-sm">PDF + .tex</div>
                <p className="bm-result-desc">
                  <b>Clean Exports.</b> Standalone LaTeX source and Poppler-checked PDFs—no bloated ZIPs.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. "A partner from first deployment to everyday operations." (Dark Section) */}
      <section className="bm-partner-section" id="workflow">
        <div className="bm-container">
          <div className="bm-partner-header">
            <div>
              <h2>From first commit to final PDF.</h2>
              <p style={{ color: "#94A3B8", marginTop: 8 }}>Three steps. Zero guesswork.</p>
            </div>
            <button className="bm-btn-dark" style={{ background: "#FFFFFF", color: "#0B0F19" }} onClick={onExploreDemo}>
              Launch Workspace ↗
            </button>
          </div>

          <div className="bm-step-grid">
            <div className="bm-step-card">
              <div className="bm-step-num">01 · INGEST</div>
              <h3 className="bm-step-title">Pin Your Codebase</h3>
              <p className="bm-step-desc">
                Link a GitHub repo or add notes. We lock to an immutable commit SHA and filter high-signal files.
              </p>
            </div>

            <div className="bm-step-card">
              <div className="bm-step-num">02 · GROUND</div>
              <h3 className="bm-step-title">Verify Evidence</h3>
              <p className="bm-step-desc">
                Inspect tests and schemas for file:line citations, then confirm your metrics.
              </p>
            </div>

            <div className="bm-step-card">
              <div className="bm-step-num">03 · EXPORT</div>
              <h3 className="bm-step-title">Tailor & Compile</h3>
              <p className="bm-step-desc">
                Match a JD, review diffs side-by-side, and export a clean LaTeX PDF.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Stack / Industry Focus Showcase */}
      <section className="bm-vertical-section">
        <div className="bm-container">
          <div className="bm-vertical-card">
            <div style={{ display: "flex", justifyContent: "center", gap: 12, marginBottom: 24, flexWrap: "wrap" }}>
              <button
                className={activeStack === "backend" ? "bm-btn-dark" : "bm-btn-outline"}
                onClick={() => setActiveStack("backend")}
                style={{
                  fontSize: 13,
                  background: activeStack === "backend" ? "#FFFFFF" : "transparent",
                  color: activeStack === "backend" ? "#0B0F19" : "#E2E8F0",
                  borderColor: "rgba(255,255,255,0.2)",
                }}
              >
                Backend & Distributed Systems
              </button>
              <button
                className={activeStack === "fullstack" ? "bm-btn-dark" : "bm-btn-outline"}
                onClick={() => setActiveStack("fullstack")}
                style={{
                  fontSize: 13,
                  background: activeStack === "fullstack" ? "#FFFFFF" : "transparent",
                  color: activeStack === "fullstack" ? "#0B0F19" : "#E2E8F0",
                  borderColor: "rgba(255,255,255,0.2)",
                }}
              >
                Full-Stack & Cloud
              </button>
              <button
                className={activeStack === "data" ? "bm-btn-dark" : "bm-btn-outline"}
                onClick={() => setActiveStack("data")}
                style={{
                  fontSize: 13,
                  background: activeStack === "data" ? "#FFFFFF" : "transparent",
                  color: activeStack === "data" ? "#0B0F19" : "#E2E8F0",
                  borderColor: "rgba(255,255,255,0.2)",
                }}
              >
                AI & Data Systems
              </button>
            </div>

            <h3 className="bm-vertical-title">{stackDetails[activeStack].title}</h3>
            <p className="bm-vertical-sub">{stackDetails[activeStack].desc}</p>

            <div style={{ display: "flex", justifyContent: "center", gap: 8, flexWrap: "wrap", marginBottom: 36 }}>
              {stackDetails[activeStack].tags.map((tag) => (
                <span
                  key={tag}
                  style={{
                    background: "rgba(255,255,255,0.06)",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: 6,
                    padding: "4px 12px",
                    fontFamily: "var(--font-code)",
                    fontSize: 12,
                    color: "#93C5FD",
                  }}
                >
                  {tag}
                </span>
              ))}
            </div>

            <button className="bm-btn-dark" style={{ background: "#FFFFFF", color: "#0B0F19", padding: "12px 28px", fontSize: 14 }} onClick={onExploreDemo}>
              Explore Demo With This Stack ↗
            </button>
          </div>
        </div>
      </section>

      {/* 9. Clean High-Contrast Footer */}
      <footer className="bm-footer">
        <div className="bm-container">
          <div className="bm-footer-grid">
            <div className="bm-footer-brand">
              <h4>curatemycv</h4>
              <p style={{ color: "#94A3B8", fontSize: 13, marginBottom: 8 }}>
                A product by <a href="https://cavite.in" target="_blank" rel="noreferrer" style={{ color: "#E2E8F0", textDecoration: "underline" }}>cavite.in</a>
              </p>
              <p>
                A complete career archive for all your resumes. Grounded in real code, typeset with LaTeX.
              </p>
              <button className="bm-btn-dark" style={{ background: "#FFFFFF", color: "#0B0F19", fontSize: 12.5, padding: "8px 16px" }} onClick={onExploreDemo}>
                Launch App ↗
              </button>
            </div>

            <div className="bm-footer-col">
              <h5>Platform</h5>
              <ul>
                <li><a href="#suite">Repository Engine</a></li>
                <li><a href="#suite">Career Library</a></li>
                <li><a href="#suite">Role Tailoring</a></li>
                <li><a href="#suite">LaTeX Export</a></li>
              </ul>
            </div>

            <div className="bm-footer-col">
              <h5>Security</h5>
              <ul>
                <li><a href="#truth">BYOK Vault</a></li>
                <li><a href="#truth">AES-256-GCM</a></li>
                <li><a href="#truth">PostgreSQL RLS</a></li>
                <li><a href="#truth">Zero Data Training</a></li>
              </ul>
            </div>

            <div className="bm-footer-col">
              <h5>Architecture</h5>
              <ul>
                <li><a href="#truth">Fastify API</a></li>
                <li><a href="#truth">Drizzle ORM</a></li>
                <li><a href="#truth">Groq Llama 3</a></li>
                <li><a href="#truth">Poppler Tooling</a></li>
              </ul>
            </div>
          </div>

          <div className="bm-footer-bottom">
            <div>© {new Date().getFullYear()} curatemycv · A product by <a href="https://cavite.in" target="_blank" rel="noreferrer" style={{ color: "inherit", textDecoration: "underline" }}>cavite.in</a>. All rights reserved.</div>
            <div style={{ color: "#34D399" }}>● ALL SYSTEMS TRUTHFUL & OPERATIONAL</div>
          </div>
        </div>
      </footer>
    </div>
  );
}
