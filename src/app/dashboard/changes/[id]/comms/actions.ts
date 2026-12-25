"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { type CommField, type CommFieldErrors, cleanBody, MAX_COMMS, validateComm } from "@/lib/comms/validate";
import { addSuggestedComms, createComm, deleteComm, saveCommBody, setCommDone, updateComm } from "@/lib/data/change-comms";
import { isUuid } from "@/lib/ids";

export type CommValues = Record<CommField, string>;
export type CommFormState = {
  errors?: string[];
  fieldErrors?: CommFieldErrors;
  /** What was typed, so a refused form keeps it. */
  values?: CommValues;
  /** Bumped after each add, so the form clears. */
  saved?: number;
  message?: string;
};

const FIELDS: CommField[] = ["kind", "audience", "title", "sender", "channel", "onDate", "body"];
const typed = (form: FormData) => Object.fromEntries(FIELDS.map((f) => [f, typeof form.get(f) === "string" ? String(form.get(f)) : ""])) as CommValues;

const NOT_FOUND = "This change no longer exists.";
const GONE = "This is no longer in the plan.";
const FULL = `A plan can hold up to ${MAX_COMMS} messages and training sessions. Remove some first.`;
const pagePath = (changeId: string) => `/dashboard/changes/${changeId}/comms`;

/** Plan one more message or training session. */
export async function createCommAction(changeId: string, prev: CommFormState, form: FormData): Promise<CommFormState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId))) return { errors: [NOT_FOUND] };
  const checked = validateComm(typed(form));
  if (!checked.ok) return { errors: checked.errors, fieldErrors: checked.fieldErrors, values: typed(form), saved: prev.saved };
  const result = await createComm(getDb(), practitioner.orgId, changeId, checked.comm);
  if (result !== "saved") return { errors: [result === "full" ? FULL : NOT_FOUND], values: typed(form), saved: prev.saved };
  revalidatePath(pagePath(changeId));
  return { saved: (prev.saved ?? 0) + 1, message: `"${checked.comm.title}" was added.` };
}

export type SuggestState = { message?: string; error?: string };

export async function addSuggestedAction(changeId: string): Promise<SuggestState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId))) return { error: NOT_FOUND };
  const { result, added } = await addSuggestedComms(getDb(), practitioner.orgId, changeId);
  if (result !== "saved") return { error: result === "full" ? FULL : NOT_FOUND };
  revalidatePath(pagePath(changeId));
  return { message: added ? `${added} ${added === 1 ? "suggestion was" : "suggestions were"} added. Edit or remove any that don't fit.` : "Every suggestion is already in the plan." };
}

export async function updateCommAction(changeId: string, commId: string, _prev: CommFormState, form: FormData): Promise<CommFormState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId)) || !isUuid(String(commId))) return { errors: [GONE] };
  const checked = validateComm(typed(form));
  if (!checked.ok) return { errors: checked.errors, fieldErrors: checked.fieldErrors, values: typed(form) };
  if (!(await updateComm(getDb(), practitioner.orgId, changeId, commId, checked.comm))) return { errors: [GONE], values: typed(form) };
  revalidatePath(pagePath(changeId));
  redirect(`${pagePath(changeId)}?done=saved`);
}

export async function setCommDoneAction(changeId: string, commId: string, done: boolean): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId)) || !isUuid(String(commId))) return { error: GONE };
  if (!(await setCommDone(getDb(), practitioner.orgId, changeId, commId, done === true))) return { error: GONE };
  revalidatePath(pagePath(changeId));
  return {};
}

/** Save a rehearsed draft back to the message it came from. */
export async function saveCommBodyAction(changeId: string, commId: string, draft: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId)) || !isUuid(String(commId))) return { error: GONE };
  const checked = cleanBody(draft);
  if (!checked.ok) return { error: checked.error };
  if (!(await saveCommBody(getDb(), practitioner.orgId, changeId, commId, checked.body))) return { error: GONE };
  revalidatePath(pagePath(changeId));
  return {};
}

export async function deleteCommAction(changeId: string, commId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId)) || !isUuid(String(commId))) return { error: GONE };
  if (!(await deleteComm(getDb(), practitioner.orgId, changeId, commId))) return { error: GONE };
  revalidatePath(pagePath(changeId));
  redirect(`${pagePath(changeId)}?done=removed`);
}
