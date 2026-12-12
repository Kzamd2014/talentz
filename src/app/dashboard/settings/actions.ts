"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { ONLY_OWNERS, requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { saveAiSettings } from "@/lib/data/ai";
import { isDemo } from "@/lib/demo";

export type AiSettingsState = { ok?: boolean; error?: string; message?: string };

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export async function saveAiSettingsAction(_prev: AiSettingsState, form: FormData): Promise<AiSettingsState> {
  const practitioner = await requirePractitioner();
  if (isDemo()) return { error: "AI settings are turned off in the demo." };
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  const provider = field(form, "provider");
  const result = await saveAiSettings(getDb(), practitioner.orgId, {
    provider,
    baseUrl: field(form, "baseUrl"),
    model: field(form, "model"),
    apiKey: field(form, "apiKey"),
  });
  if (!result.ok) return { error: result.error };
  await recordActivity(getDb(), practitioner, "ai_settings_changed");
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: provider === "none" ? "AI is off and the key was removed." : "Saved. The key is stored encrypted and won't be shown again." };
}
