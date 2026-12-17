"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { ONLY_OWNERS, requirePractitioner } from "@/lib/auth/session";
import { createApiKey, MAX_KEY_NAME, MAX_KEYS, revokeApiKey } from "@/lib/data/api-keys";
import { isUuid } from "@/lib/ids";

export type ApiKeyState = { error?: string; fieldError?: string; key?: string; name?: string; saved?: number };

/** Create an API key. Owners only; the key is shown once. */
export async function createApiKeyAction(prev: ApiKeyState, form: FormData): Promise<ApiKeyState> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  const name = String(form.get("name") ?? "").replace(/\s+/g, " ").trim();
  const scope = form.get("scope") === "read_write" ? "read_write" : "read";
  if (!name) return { fieldError: "Name the key, for example after the system that will use it.", saved: prev.saved };
  if (name.length > MAX_KEY_NAME) return { fieldError: `Keep the name to ${MAX_KEY_NAME} characters.`, saved: prev.saved };
  const result = await createApiKey(getDb(), practitioner, { name, scope });
  if (!result.ok) {
    if (result.reason === "demo") return { error: "API keys are turned off in the demo." };
    if (result.reason === "too-many") return { error: `An organization can have up to ${MAX_KEYS} keys. Revoke one first.` };
    return { error: ONLY_OWNERS };
  }
  revalidatePath("/dashboard/settings");
  return { key: result.key, name, saved: (prev.saved ?? 0) + 1 };
}

export async function revokeApiKeyAction(keyId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (!isUuid(String(keyId))) return { error: "This key no longer exists. Reload the page." };
  const result = await revokeApiKey(getDb(), practitioner, keyId);
  if (result === "not-owner") return { error: ONLY_OWNERS };
  if (result === "not-found") return { error: "This key was already revoked. Reload the page." };
  revalidatePath("/dashboard/settings");
  return {};
}
