/**
 * The AI providers an organization can choose. Each is a small client with
 * one method: send a prompt, get back JSON text. Tests pass in a stand-in
 * client, so no test ever calls a real provider.
 */
import Anthropic from "@anthropic-ai/sdk";
import { type AiProvider, DEFAULT_ANTHROPIC_MODEL, PROVIDER_INFO } from "./constants";

export { type AiProvider, DEFAULT_ANTHROPIC_MODEL, PROVIDER_INFO, PROVIDERS } from "./constants";
/** How long one AI request may take before Talentz shows the non-AI result. */
export const AI_TIMEOUT_MS = 60_000;

export type AiSettings = { provider: AiProvider; baseUrl: string | null; model: string | null; apiKey: string };

export type AiRequest = {
  /** Instructions for the model. */
  system: string;
  /** The data to work on. */
  prompt: string;
  /** JSON schema the answer must follow. */
  schema: Record<string, unknown>;
  signal?: AbortSignal;
};

export interface AiClient {
  /** Returns the model's JSON answer as text. Throws on any failure. */
  completeJson(request: AiRequest): Promise<string>;
}

export class AiError extends Error {}

/** Claude, through Anthropic's official SDK. */
export function anthropicClient(apiKey: string, model = DEFAULT_ANTHROPIC_MODEL, client?: Anthropic): AiClient {
  const sdk = client ?? new Anthropic({ apiKey, maxRetries: 1, timeout: AI_TIMEOUT_MS });
  // Models that support server-side fallbacks retry on a substitute model if
  // the first one declines, instead of failing.
  const withFallbacks = /^claude-(opus-5-5|opus-5|sonnet-5-5|fable-5-[12])$/.test(model);
  return {
    async completeJson({ system, prompt, schema, signal }) {
      const message = await sdk.beta.messages.create(
        {
          model,
          max_tokens: 16000,
          system,
          messages: [{ role: "user", content: prompt }],
          // Grouping comments and drafting a plan are routine work.
          output_config: { effort: "low", format: { type: "json_schema", schema } },
          ...(withFallbacks ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
        },
        { signal },
      );
      if (message.stop_reason === "refusal") throw new AiError("The model declined this request.");
      if (message.stop_reason === "max_tokens") throw new AiError("The answer was too long.");
      const text = message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
      if (!text) throw new AiError("The model returned no answer.");
      return text;
    },
  };
}

/**
 * The fixed API addresses of the providers Talentz knows. They are set here,
 * never taken from the browser. OpenAI and Gemini both accept a JSON schema
 * for the answer; DeepSeek only promises JSON.
 */
export const PRESET_ENDPOINTS: Record<"openai" | "gemini" | "deepseek", { baseUrl: string; jsonSchema: boolean }> = {
  openai: { baseUrl: "https://api.openai.com/v1", jsonSchema: true },
  gemini: { baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", jsonSchema: true },
  deepseek: { baseUrl: "https://api.deepseek.com", jsonSchema: false },
};

/** Any service with an OpenAI-style chat completions API (OpenAI, Gemini, DeepSeek, local models...). */
export function openAiCompatibleClient(
  baseUrl: string,
  apiKey: string,
  model: string,
  fetcher: typeof fetch = fetch,
  options: { jsonSchema?: boolean } = {},
): AiClient {
  const url = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
  return {
    async completeJson({ system, prompt, schema, signal }) {
      const response = await fetcher(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: `${system}\n\nReply with JSON only, following this JSON schema:\n${JSON.stringify(schema)}` },
            { role: "user", content: prompt },
          ],
          response_format: options.jsonSchema
            ? { type: "json_schema", json_schema: { name: "answer", schema, strict: true } }
            : { type: "json_object" },
        }),
        signal: signal ?? AbortSignal.timeout(AI_TIMEOUT_MS),
      });
      if (!response.ok) throw new AiError(`The AI service answered ${response.status}.`);
      const body = (await response.json()) as { choices?: { message?: { content?: string } }[] };
      const text = body.choices?.[0]?.message?.content;
      if (!text) throw new AiError("The AI service returned no answer.");
      return text;
    },
  };
}

export function clientFor(settings: AiSettings): AiClient {
  if (settings.provider === "anthropic") {
    return anthropicClient(settings.apiKey, settings.model || DEFAULT_ANTHROPIC_MODEL);
  }
  if (settings.provider === "openai-compatible") {
    return openAiCompatibleClient(settings.baseUrl ?? "", settings.apiKey, settings.model ?? "");
  }
  const preset = PRESET_ENDPOINTS[settings.provider];
  const model = settings.model || PROVIDER_INFO[settings.provider].defaultModel || "";
  return openAiCompatibleClient(preset.baseUrl, settings.apiKey, model, fetch, { jsonSchema: preset.jsonSchema });
}

/** Parse JSON from a model, allowing a ```json fence around it. */
export function parseJson(text: string): unknown {
  const fenced = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  try {
    return JSON.parse(fenced ? fenced[1] : text);
  } catch {
    throw new AiError("The AI answer wasn't valid JSON.");
  }
}
