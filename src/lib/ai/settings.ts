/** Checks for the AI settings form. Pure, shared by the server and tests. */
import { type AiProvider, PROVIDERS } from "./constants";
import { isPrivateHost } from "./private-host";

export const KEY_MAX = 500;

export type AiSettingsInput = { provider: string; baseUrl?: string; model?: string; apiKey?: string };

export type AiSettingsCheck =
  | { ok: true; off: true }
  | { ok: true; off: false; provider: AiProvider; baseUrl: string | null; model: string | null; apiKey: string | null }
  | { ok: false; error: string };

/**
 * Plain http, and addresses on this machine or a private network, are allowed
 * only for local testing and local models, with AI_ALLOW_HTTP_BASE_URL=on.
 */
const allowHttp = () => process.env.AI_ALLOW_HTTP_BASE_URL === "on";

/**
 * provider "none" turns AI off. A blank key keeps the saved one; a key is
 * required when none is saved yet.
 */
export function validateAiSettings(input: AiSettingsInput, hasSavedKey: boolean): AiSettingsCheck {
  if (input.provider === "none") return { ok: true, off: true };
  if (!PROVIDERS.includes(input.provider as AiProvider)) return { ok: false, error: "Choose an AI provider." };
  const provider = input.provider as AiProvider;
  const apiKey = (input.apiKey ?? "").trim();
  const model = (input.model ?? "").trim().slice(0, 100) || null;
  if (!apiKey && !hasSavedKey) return { ok: false, error: "Enter an API key." };
  if (apiKey.length > KEY_MAX || /\s/.test(apiKey)) return { ok: false, error: "That API key doesn't look right." };

  let baseUrl: string | null = null;
  if (provider === "openai-compatible") {
    const raw = (input.baseUrl ?? "").trim();
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return { ok: false, error: "Enter the service's API address, for example https://api.deepseek.com/v1." };
    }
    if (url.protocol !== "https:" && !(url.protocol === "http:" && allowHttp())) {
      return { ok: false, error: "The API address must start with https://." };
    }
    if (isPrivateHost(url.hostname) && !allowHttp()) {
      return { ok: false, error: "The API address can't point to this machine or a private network." };
    }
    if (url.username || url.password) return { ok: false, error: "Leave the user name and password out of the address." };
    if (!model) return { ok: false, error: "Enter the model name, for example deepseek-chat." };
    baseUrl = url.toString().replace(/\/+$/, "");
  }
  // Known providers use their fixed address; a blank model uses the current default.
  return { ok: true, off: false, provider, baseUrl, model, apiKey: apiKey || null };
}
