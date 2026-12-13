"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { createStakeholder, deleteStakeholder, updateStakeholder } from "@/lib/data/stakeholders";
import { isUuid } from "@/lib/ids";
import { isPseudonymous } from "@/lib/data/pseudonyms";
import { type StakeholderField, type StakeholderFieldErrors, validateStakeholder } from "@/lib/stakeholders/validate";

export type StakeholderFormState = {
  errors?: string[];
  fieldErrors?: StakeholderFieldErrors;
  /** What was typed, so a refused form keeps it. */
  values?: Record<StakeholderField, string>;
  /** Bumped after each save, so the add form clears. */
  saved?: number;
  message?: string;
};

const FIELDS: StakeholderField[] = ["name", "group", "notes", "influence", "support", "action", "actionOwner"];

const typed = (form: FormData) =>
  Object.fromEntries(FIELDS.map((f) => [f, typeof form.get(f) === "string" ? String(form.get(f)) : ""])) as Record<StakeholderField, string>;

const NOT_FOUND = "This change no longer exists.";
const GONE = "This stakeholder no longer exists.";
const mapPath = (changeId: string) => `/dashboard/changes/${changeId}/stakeholders`;

/** Add a stakeholder to a change's map. */
export async function createStakeholderAction(changeId: string, prev: StakeholderFormState, form: FormData): Promise<StakeholderFormState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId))) return { errors: [NOT_FOUND] };
  const result = validateStakeholder(typed(form));
  if (!result.ok) return { errors: result.errors, fieldErrors: result.fieldErrors, values: typed(form), saved: prev.saved };
  const id = await createStakeholder(getDb(), practitioner.orgId, changeId, result.stakeholder);
  if (!id) return { errors: [NOT_FOUND], values: typed(form), saved: prev.saved };
  revalidatePath(mapPath(changeId));
  // In pseudonymous mode the map shows codes, so the message names no one.
  const hidden = await isPseudonymous(getDb(), practitioner.orgId);
  return { saved: (prev.saved ?? 0) + 1, message: hidden ? "Added to the map." : `${result.stakeholder.name} was added to the map.` };
}

export async function updateStakeholderAction(
  changeId: string,
  stakeholderId: string,
  _prev: StakeholderFormState,
  form: FormData,
): Promise<StakeholderFormState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId)) || !isUuid(String(stakeholderId))) return { errors: [GONE] };
  // In pseudonymous mode the form can't show the name, so a blank name keeps it.
  const keepBlankName = await isPseudonymous(getDb(), practitioner.orgId);
  const result = validateStakeholder(typed(form), { keepBlankName });
  if (!result.ok) return { errors: result.errors, fieldErrors: result.fieldErrors, values: typed(form) };
  const input = { ...result.stakeholder, name: result.stakeholder.name || null };
  if (!(await updateStakeholder(getDb(), practitioner.orgId, changeId, stakeholderId, input))) {
    return { errors: [GONE], values: typed(form) };
  }
  revalidatePath(mapPath(changeId));
  redirect(`${mapPath(changeId)}?done=saved`);
}

export async function deleteStakeholderAction(changeId: string, stakeholderId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId)) || !isUuid(String(stakeholderId))) return { error: GONE };
  if (!(await deleteStakeholder(getDb(), practitioner.orgId, changeId, stakeholderId))) return { error: GONE };
  revalidatePath(mapPath(changeId));
  redirect(`${mapPath(changeId)}?done=removed`);
}
