export const CURATED_GROQ_MODELS = [
  { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B Versatile" },
  { id: "llama-3.1-8b-instant", label: "Llama 3.1 8B Instant" },
  { id: "mixtral-8x7b-32768", label: "Mixtral 8x7B" },
] as const;

export interface ProbeResult {
  ok: boolean;
  provider: "groq";
  model: string;
  message: string;
}

/**
 * Runs an explicit, user-consented connection probe against Groq's models endpoint.
 */
export async function probeGroqConnection(
  apiKey: string,
  model: string,
  fetchFn: typeof fetch = fetch
): Promise<ProbeResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetchFn("https://api.groq.com/openai/v1/models", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        ok: false,
        provider: "groq",
        model,
        message: `Groq returned HTTP ${res.status}. Check your API key.`,
      };
    }

    return {
      ok: true,
      provider: "groq",
      model,
      message: "Connected to Groq successfully.",
    };
  } catch (err) {
    return {
      ok: false,
      provider: "groq",
      model,
      message: err instanceof Error ? err.message : "Network error during Groq probe.",
    };
  } finally {
    clearTimeout(timer);
  }
}
