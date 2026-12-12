/** AI constants safe to import in browser code (no SDK). */
export type AiProvider = "anthropic" | "openai" | "gemini" | "deepseek" | "openai-compatible";
export const PROVIDERS: AiProvider[] = ["anthropic", "openai", "gemini", "deepseek", "openai-compatible"];
export const DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-5";

export type ProviderInfo = {
  /** Name shown in the provider picker. */
  label: string;
  /** Model used when the practitioner leaves the model blank. Null means they must enter one. */
  defaultModel: string | null;
  /** Where to create an API key, shown under the key field, and whose site it is. */
  keyUrl: string | null;
  company: string | null;
  /** A plain-language tip shown under the key field. */
  note?: string;
};

/**
 * What the settings page shows for each provider. Defaults checked against
 * each provider's docs on Dec 12, 2026; a blank model always uses the
 * current default here, so updating it updates every organization that
 * didn't pick its own.
 */
export const PROVIDER_INFO: Record<AiProvider, ProviderInfo> = {
  anthropic: { label: "Claude (Anthropic)", defaultModel: DEFAULT_ANTHROPIC_MODEL, keyUrl: "https://console.anthropic.com/settings/keys", company: "Anthropic" },
  openai: { label: "ChatGPT (OpenAI)", defaultModel: "gpt-6.2-sol", keyUrl: "https://platform.openai.com/api-keys", company: "OpenAI", note: "API keys are separate from a ChatGPT subscription." },
  gemini: { label: "Gemini (Google)", defaultModel: "gemini-3.8-flash", keyUrl: "https://aistudio.google.com/apikey", company: "Google AI Studio", note: "Turn on billing for the key: on Google's free tier, what you send may be used to improve Google's products." },
  deepseek: { label: "DeepSeek", defaultModel: "deepseek-flash", keyUrl: "https://platform.deepseek.com/api_keys", company: "DeepSeek" },
  "openai-compatible": { label: "Other OpenAI-compatible service", defaultModel: null, keyUrl: null, company: null },
};
