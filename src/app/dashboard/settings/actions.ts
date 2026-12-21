"use server";

import { addFairnessField, MAX_FAIRNESS_FIELDS, removeFairnessField, updateFairnessChoices } from "@/lib/data/fairness-fields";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { ONLY_OWNERS, requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { saveAiSettings } from "@/lib/data/ai";
import { saveChannelSettings, sendTestMessage } from "@/lib/data/channels";
import { savePrivacySettings } from "@/lib/data/privacy";
import { saveRetentionSettings } from "@/lib/data/retention";
import { setPseudonymous } from "@/lib/data/pseudonyms";
import { saveTalentSettings } from "@/lib/data/talent-settings";
import { type RetentionField, validateRetention } from "@/lib/privacy/retention";
import { validatePrivacySettings } from "@/lib/privacy/notice";
import { isDemo } from "@/lib/demo";
import { isUuid } from "@/lib/ids";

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

export type ChannelSettingsState = {
  ok?: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Partial<Record<"kind" | "team" | "practitioners", string>>;
  /** What was typed, kept when saving fails so it needn't be pasted again. */
  values?: { team: string; practitioners: string };
};

/** Slack or Teams webhook addresses. Owners only; off in the demo. */
export async function saveChannelSettingsAction(_prev: ChannelSettingsState, form: FormData): Promise<ChannelSettingsState> {
  const practitioner = await requirePractitioner();
  if (isDemo()) return { error: "Slack and Teams messages are turned off in the demo." };
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  const result = await saveChannelSettings(getDb(), practitioner.orgId, {
    kind: field(form, "kind"),
    team: field(form, "team"),
    practitioners: field(form, "practitioners"),
    removeTeam: field(form, "removeTeam") === "on",
    removePractitioners: field(form, "removePractitioners") === "on",
  });
  if (!result) return { error: "Your organization could not be found. Reload the page." };
  if (!result.ok) return { fieldErrors: result.errors, values: { team: field(form, "team"), practitioners: field(form, "practitioners") } };
  await recordActivity(getDb(), practitioner, "channel_settings_changed");
  revalidatePath("/dashboard/settings");
  return {
    ok: true,
    message:
      field(form, "kind") === "none"
        ? "Slack and Teams messages are off, and the addresses were removed."
        : "Saved. Addresses are stored encrypted and won't be shown again in full.",
  };
}

export type TestMessageState = { ok?: boolean; message?: string };

/** Send a test message to the team or practitioners' channel. */
export async function sendTestMessageAction(target: "team" | "practitioners"): Promise<TestMessageState> {
  const practitioner = await requirePractitioner();
  if (isDemo()) return { message: "Slack and Teams messages are turned off in the demo." };
  if (practitioner.role !== "owner") return { message: ONLY_OWNERS };
  const result = await sendTestMessage(getDb(), practitioner.orgId, target === "practitioners" ? "practitioners" : "team");
  if (!result) return { message: "Save an address for that channel first." };
  return result.ok
    ? { ok: true, message: "Sent. Check the channel." }
    : { message: `The test message didn't arrive: ${result.error} Check the address, or make a new webhook.` };
}

const FIELD_GONE = "This field no longer exists. Reload the page.";

export type FairnessFieldState = {
  ok?: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Partial<Record<"name" | "choices", string>>;
  values?: { name: string; choices: string };
};

/** Add an optional fairness field, such as gender or an age band. Owners only. */
export async function addFairnessFieldAction(_prev: FairnessFieldState, form: FormData): Promise<FairnessFieldState> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  const values = { name: field(form, "name").slice(0, 200), choices: field(form, "choices").slice(0, 2000) };
  const result = await addFairnessField(getDb(), practitioner.orgId, values);
  if (!result.ok) {
    if ("reason" in result) return { error: `You can have up to ${MAX_FAIRNESS_FIELDS} fairness fields. Remove one first.`, values };
    return { fieldErrors: result.errors, values };
  }
  await recordActivity(getDb(), practitioner, "fairness_field_added", { text: values.name.trim().replace(/\s+/g, " ") });
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/people");
  return { ok: true, message: "Field added. Fill it in on each person's page or with a CSV import." };
}

/** Change a field's choices. A value whose choice was taken away is deleted. Owners only. */
export async function updateFairnessChoicesAction(fieldId: string, _prev: FairnessFieldState, form: FormData): Promise<FairnessFieldState> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (!isUuid(String(fieldId))) return { error: FIELD_GONE };
  const choices = field(form, "choices").slice(0, 2000);
  const result = await updateFairnessChoices(getDb(), practitioner.orgId, fieldId, choices);
  if (!result.ok) return "reason" in result ? { error: FIELD_GONE } : { fieldErrors: result.errors, values: { name: "", choices } };
  await recordActivity(getDb(), practitioner, "fairness_field_changed", { text: result.name ?? "" });
  revalidatePath("/dashboard/settings");
  const cleared = result.cleared ?? 0;
  return { ok: true, message: cleared ? `Choices saved. ${cleared} ${cleared === 1 ? "value was" : "values were"} cleared.` : "Choices saved." };
}

/** Turn a fairness field off: it and every value in it are deleted. Owners only; the page confirms first. */
export async function removeFairnessFieldAction(fieldId: string): Promise<{ error?: string; message?: string }> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (!isUuid(String(fieldId))) return { error: FIELD_GONE };
  const removed = await removeFairnessField(getDb(), practitioner.orgId, fieldId);
  if (removed === null) return { error: FIELD_GONE };
  await recordActivity(getDb(), practitioner, "fairness_field_removed", { text: removed.name });
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/people");
  return { message: `${removed.name} removed, with ${removed.values} ${removed.values === 1 ? "value" : "values"}.` };
}
