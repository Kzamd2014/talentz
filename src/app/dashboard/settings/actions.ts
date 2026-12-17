"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { ONLY_OWNERS, requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { saveAiSettings } from "@/lib/data/ai";
import { savePrivacySettings } from "@/lib/data/privacy";
import { saveRetentionSettings } from "@/lib/data/retention";
import { setPseudonymous } from "@/lib/data/pseudonyms";
import { saveTalentSettings } from "@/lib/data/talent-settings";
import { type RetentionField, validateRetention } from "@/lib/privacy/retention";
import { validatePrivacySettings } from "@/lib/privacy/notice";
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

export type PrivacySettingsState = {
  ok?: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Partial<Record<"contact" | "policyUrl", string>>;
  values?: { contact: string; policyUrl: string };
};

/** The contact and policy link shown in every survey's privacy notice. Owners only. */
export async function savePrivacySettingsAction(_prev: PrivacySettingsState, form: FormData): Promise<PrivacySettingsState> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  const values = { contact: field(form, "contact"), policyUrl: field(form, "policyUrl") };
  const checked = validatePrivacySettings(values);
  if (!checked.ok) return { fieldErrors: checked.errors, values };
  if (!(await savePrivacySettings(getDb(), practitioner.orgId, checked.settings))) {
    return { error: "Your organization could not be found. Reload the page.", values };
  }
  // No page refresh: the form already shows what was saved, and a refresh would drop keyboard focus.
  return { ok: true, message: "Saved. Surveys show this in their privacy notice from now on." };
}

export type RetentionState = {
  ok?: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Partial<Record<RetentionField, string>>;
  values?: Record<RetentionField, string>;
};

/** How long survey emails, comments and closed plans are kept. Owners only. */
export async function saveRetentionAction(_prev: RetentionState, form: FormData): Promise<RetentionState> {
  const practitioner = await requirePractitioner();
  if (isDemo()) return { error: "Retention settings are fixed in the demo, which deletes everything after a day." };
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  const values = { inviteDays: field(form, "inviteDays"), commentMonths: field(form, "commentMonths"), planMonths: field(form, "planMonths"), reviewMonths: field(form, "reviewMonths") };
  const checked = validateRetention(values);
  if (!checked.ok) return { fieldErrors: checked.errors, values };
  if (!(await saveRetentionSettings(getDb(), practitioner.orgId, checked.settings))) {
    return { error: "Your organization could not be found. Reload the page.", values };
  }
  await recordActivity(getDb(), practitioner, "retention_changed");
  return { ok: true, message: "Saved. The daily cleanup uses these from now on." };
}

export type PseudonymousState = { error?: string; message?: string };

/** Turn pseudonymous mode on or off. Owners only; the data layer checks again. */
export async function setPseudonymousAction(_prev: PseudonymousState, form: FormData): Promise<PseudonymousState> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  const on = field(form, "pseudonymous") === "on";
  if ((await setPseudonymous(getDb(), practitioner.orgId, practitioner.userId, on)) !== "ok") return { error: ONLY_OWNERS };
  await recordActivity(getDb(), practitioner, on ? "pseudonymous_turned_on" : "pseudonymous_turned_off");
  revalidatePath("/dashboard", "layout");
  return {
    message: on
      ? "Pseudonymous mode is on. People and stakeholders now show as codes."
      : "Pseudonymous mode is off. Names show again.",
  };
}

export type TalentSettingsState = { error?: string; message?: string };

/** Whether managers can propose placements, and whether people see their own placement. Owners only. */
export async function saveTalentSettingsAction(_prev: TalentSettingsState, form: FormData): Promise<TalentSettingsState> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  const settings = { managersCanPropose: field(form, "managersCanPropose") === "on", sharePlacementWithPerson: field(form, "sharePlacementWithPerson") === "on" };
  if (!(await saveTalentSettings(getDb(), practitioner.orgId, settings))) return { error: "Your organization could not be found. Reload the page." };
  await recordActivity(getDb(), practitioner, "talent_settings_changed");
  revalidatePath("/dashboard/settings");
  return { message: "Saved." };
}
