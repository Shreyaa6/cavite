import {
  JdTailorResultSchema,
  type CareerEntry,
  type JdMatchItem,
  type JdRequirement,
  type JdTailorResult,
  type ResumeSection,
  type TailorSuggestion,
} from "@cavite/contracts";

export const JD_TAILOR_PROMPT_VERSION = "jd-tailor-v1";

export interface TailorAgentInput {
  jdText: string;
  sections: ResumeSection[];
  careerEntries: CareerEntry[];
  groq?: {
    apiKey: string;
    model: string;
    fetchFn?: typeof fetch;
  };
  onStage?: (stage: string) => Promise<void>;
}

/**
 * Multi-stage JD Tailoring Agent:
 * 1. Parse JD into structured requirements
 * 2. Map requirements to reviewed Career Library evidence & identify honest gaps
 * 3. Generate scoped before/after diffs ONLY for unlocked sections
 */
export async function runJdTailorAgent(
  input: TailorAgentInput
): Promise<JdTailorResult> {
  await input.onStage?.("parsing_jd");
  const requirements = parseJobDescription(input.jdText);

  await input.onStage?.("mapping_evidence");
  const matches = mapEvidenceToRequirements(requirements, input.careerEntries);

  await input.onStage?.("generating_diffs");
  const unlockedSections = input.sections.filter((s) => !s.locked);

  if (input.groq) {
    return runWithGroq({
      jdText: input.jdText,
      requirements,
      matches,
      unlockedSections,
      careerEntries: input.careerEntries,
      apiKey: input.groq.apiKey,
      model: input.groq.model,
      fetchFn: input.groq.fetchFn ?? fetch,
    });
  }

  return buildLocalHeuristicResult(requirements, matches, unlockedSections, input.careerEntries);
}

/**
 * Stage 1: Extracts bounded requirements from raw JD text.
 */
export function parseJobDescription(jdText: string): JdRequirement[] {
  const lines = jdText
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s•\-*]+/, "").trim())
    .filter((l) => l.length >= 12);

  let currentCategory: JdRequirement["category"] = "required";
  const out: JdRequirement[] = [];

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (lower.includes("preferred") || lower.includes("nice to have") || lower.includes("bonus")) {
      currentCategory = "preferred";
      continue;
    }
    if (lower.includes("responsibilit") || lower.includes("what you'll do")) {
      currentCategory = "responsibility";
      continue;
    }
    if (lower.includes("requirement") || lower.includes("qualification")) {
      currentCategory = "required";
      continue;
    }

    out.push({
      id: `req-${out.length + 1}`,
      category: currentCategory,
      text: line.slice(0, 240),
    });

    if (out.length >= 10) break;
  }

  if (out.length === 0) {
    out.push({
      id: "req-1",
      category: "required",
      text: jdText.trim().slice(0, 240),
    });
  }

  return out;
}

/**
 * Stage 2: Maps each requirement to reviewed Career Library entries.
 * Never fabricates matches; uncovered requirements become explicit "gap" items.
 */
export function mapEvidenceToRequirements(
  requirements: JdRequirement[],
  entries: CareerEntry[]
): JdMatchItem[] {
  return requirements.map((req) => {
    const tokens = extractKeywords(req.text);
    const scored = entries
      .map((entry) => {
        const haystack = `${entry.title} ${entry.organization} ${entry.description}`.toLowerCase();
        const hits = tokens.filter((t) => haystack.includes(t));
        return { entry, hits };
      })
      .filter((x) => x.hits.length > 0)
      .sort((a, b) => b.hits.length - a.hits.length);

    if (scored.length === 0) {
      return {
        requirementId: req.id,
        requirementText: req.text,
        status: "gap",
        evidenceIds: [],
        note: "No matching evidence found in your Career Library.",
      };
    }

    const topHits = scored[0].hits.length;
    const status = topHits >= 2 ? "matched" : "partial";
    return {
      requirementId: req.id,
      requirementText: req.text,
      status,
      evidenceIds: scored.slice(0, 2).map((s) => s.entry.id),
      note: `Supported by ${scored
        .slice(0, 2)
        .map((s) => s.entry.title)
        .join(", ")} (matched: ${scored[0].hits.slice(0, 4).join(", ")}).`,
    };
  });
}

function buildLocalHeuristicResult(
  requirements: JdRequirement[],
  matches: JdMatchItem[],
  unlockedSections: ResumeSection[],
  entries: CareerEntry[]
): JdTailorResult {
  const matchedKeywords = Array.from(
    new Set(
      matches
        .filter((m) => m.status !== "gap")
        .flatMap((m) => extractKeywords(m.requirementText))
    )
  ).slice(0, 5);

  const suggestions: TailorSuggestion[] = unlockedSections
    .slice(0, 2)
    .map((sec, idx) => {
      const relevantMatch = matches.find((m) => m.evidenceIds.length > 0);
      const evidenceIds = relevantMatch?.evidenceIds ?? entries.slice(0, 1).map((e) => e.id);
      const hasNumbers = /\d+%|\d+x|\d+ms|\d+k/i.test(sec.content);

      const after =
        matchedKeywords.length > 0 && idx === 0
          ? `${sec.content.trim()} Aligned with role focus areas: ${matchedKeywords.join(", ")}.`
          : sec.content;

      return {
        id: `sug-${idx + 1}`,
        sectionId: sec.id,
        sectionHeading: sec.heading,
        before: sec.content,
        after,
        rationale:
          matchedKeywords.length > 0
            ? `Highlights verified career evidence matching: ${matchedKeywords.join(", ")}.`
            : "Preserves original wording; no stronger verified match found.",
        evidenceIds,
        questions: hasNumbers
          ? []
          : ["Do you have a measured latency, scale, or reliability result to add here?"],
      };
    });

  return JdTailorResultSchema.parse({
    mode: "local-heuristic",
    model: "deterministic-matcher-v1",
    promptVersion: JD_TAILOR_PROMPT_VERSION,
    requirements,
    matches,
    suggestions,
  });
}

async function runWithGroq(params: {
  jdText: string;
  requirements: JdRequirement[];
  matches: JdMatchItem[];
  unlockedSections: ResumeSection[];
  careerEntries: CareerEntry[];
  apiKey: string;
  model: string;
  fetchFn: typeof fetch;
}): Promise<JdTailorResult> {
  const systemPrompt = [
    "You are Cavite's truth-first resume tailoring engine.",
    "STRICT RULES:",
    "1. NEVER invent metrics, percentages, job titles, or skills not present in careerEntries.",
    "2. ONLY propose suggestions for the provided unlockedSections.",
    "3. If a quantitative metric would help but is missing, put a clarifying question in `questions`.",
    "4. Return valid JSON matching: { suggestions: [{ id, sectionId, sectionHeading, before, after, rationale, evidenceIds, questions }] }.",
  ].join("\n");

  const userPayload = {
    requirements: params.requirements,
    matches: params.matches,
    unlockedSections: params.unlockedSections,
    careerEntries: params.careerEntries.map((e) => ({
      id: e.id,
      type: e.type,
      title: e.title,
      organization: e.organization,
      description: e.description,
    })),
  };

  const res = await params.fetchFn("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      model: params.model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: JSON.stringify(userPayload) },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`Groq tailoring request failed with HTTP ${res.status}.`);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const raw = data.choices?.[0]?.message?.content ?? "{}";
  const parsed = JSON.parse(raw) as { suggestions?: unknown[] };

  // Enforce lock invariant server-side: drop any suggestion targeting a locked/unknown section
  const unlockedIds = new Set(params.unlockedSections.map((s) => s.id));
  const rawSuggestions = Array.isArray(parsed.suggestions) ? parsed.suggestions : [];
  const filtered = rawSuggestions.filter(
    (s): s is Record<string, unknown> =>
      typeof s === "object" &&
      s !== null &&
      typeof (s as Record<string, unknown>).sectionId === "string" &&
      unlockedIds.has((s as Record<string, unknown>).sectionId as string)
  );

  return JdTailorResultSchema.parse({
    mode: "groq",
    model: params.model,
    promptVersion: JD_TAILOR_PROMPT_VERSION,
    requirements: params.requirements,
    matches: params.matches,
    suggestions: filtered,
  });
}

const STOPWORDS = new Set([
  "and", "the", "for", "are", "but", "not", "you", "all", "can", "our", "any",
  "with", "that", "this", "from", "have", "will", "your", "team", "work",
  "experience", "strong", "using", "build", "design", "develop", "skills",
  "years", "ability", "good", "knowledge", "understanding", "into",
]);

function extractKeywords(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9+#.\s-]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
    )
  );
}
