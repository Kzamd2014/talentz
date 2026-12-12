"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { saveAiSettings } from "@/lib/data/ai";

export type AiSettingsState = { ok?: boolean; error?: string; message?: string };

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export async function saveAiSettingsAction(_prev: AiSettingsState, form: FormData): Promise<AiSettingsState> {
  const practitioner = await requirePractitioner();
  const provider = field(form, "provider");
  const result = await saveAiSettings(getDb(), practitioner.orgId, {
    provider,
    baseUrl: field(form, "baseUrl"),
    model: field(form, "model"),
    apiKey: field(form, "apiKey"),
  });
  if (!result.ok) return { error: result.error };
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: provider === "none" ? "AI is off and the key was removed." : "Saved. The key is stored encrypted and won't be shown again." };
}
