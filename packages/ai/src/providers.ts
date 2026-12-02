import type { ProviderId } from "@cavite/contracts";
import { CURATED_GROQ_MODELS, probeGroqConnection } from "./groq.js";

export interface ProviderModelMeta {
  id: string;
  label: string;
  jsonMode: "json_object" | "json_schema";
  contextWindow: number;
}

export const PROVIDER_CATALOG: Record<
  ProviderId,
  { label: string; models: readonly ProviderModelMeta[] }
> = {
  groq: {
    label: "Groq",
    models: CURATED_GROQ_MODELS.map((m) => ({
      id: m.id,
      label: m.label,
      jsonMode: "json_object" as const,
      contextWindow: 32768,
    })),
  },
  openai: {
    label: "OpenAI",
    models: [
      { id: "gpt-4o-mini", label: "GPT-4o Mini", jsonMode: "json_schema", contextWindow: 128000 },
      { id: "gpt-4o", label: "GPT-4o", jsonMode: "json_schema", contextWindow: 128000 },
    ],
  },
  anthropic: {
    label: "Anthropic",
    models: [
      { id: "claude-3-5-haiku-latest", label: "Claude 3.5 Haiku", jsonMode: "json_object", contextWindow: 200000 },
      { id: "claude-3-7-sonnet-latest", label: "Claude 3.7 Sonnet", jsonMode: "json_object", contextWindow: 200000 },
    ],
  },
  gemini: {
    label: "Google Gemini",
    models: [
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", jsonMode: "json_schema", contextWindow: 1000000 },
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", jsonMode: "json_schema", contextWindow: 1000000 },
    ],
  },
};

/**
 * Runs an explicit, user-consented connection probe against the selected provider.
 * Never falls back to another provider.
 */
export async function probeProviderConnection(
  provider: ProviderId,
  apiKey: string,
  model: string,
  fetchFn: typeof fetch = fetch
): Promise<{ ok: boolean; provider: ProviderId; model: string; message: string }> {
  if (provider === "groq") {
    return probeGroqConnection(apiKey, model, fetchFn);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    if (provider === "openai") {
      const res = await fetchFn("https://api.openai.com/v1/models", {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: controller.signal,
      });
      return {
        ok: res.ok,
        provider,
        model,
        message: res.ok ? "Connected to OpenAI." : `OpenAI returned HTTP ${res.status}.`,
      };
    }

    if (provider === "anthropic") {
      const res = await fetchFn("https://api.anthropic.com/v1/models", {
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        signal: controller.signal,
      });
      return {
        ok: res.ok,
        provider,
        model,
        message: res.ok ? "Connected to Anthropic." : `Anthropic returned HTTP ${res.status}.`,
      };
    }

    // Gemini
    const res = await fetchFn(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { signal: controller.signal }
    );
    return {
      ok: res.ok,
      provider,
      model,
      message: res.ok ? "Connected to Gemini." : `Gemini returned HTTP ${res.status}.`,
    };
  } catch (err) {
    return {
      ok: false,
      provider,
      model,
      message: err instanceof Error ? err.message : `Probe failed for ${provider}.`,
    };
  } finally {
    clearTimeout(timer);
  }
}
