"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { type ChangeFieldErrors, cleanRoundLabel, validateChange } from "@/lib/changes/validate";
import {
  attachAssessment,
  createChange,
  deleteChange,
  detachAssessment,
  setRoundLabel,
  updateChange,
} from "@/lib/data/changes";
import { isUuid } from "@/lib/ids";

export type ChangeFormState = {
  errors?: string[];
  fieldErrors?: ChangeFieldErrors;
  /** What was typed, so a refused form keeps it. */
  values?: { name: string; description: string; startDate: string; goLiveDate: string };
  ok?: boolean;
};

const typed = (form: FormData) => {
  const text = (key: string) => {
    const value = form.get(key);
    return typeof value === "string" ? value : "";
  };
  return { name: text("name"), description: text("description"), startDate: text("startDate"), goLiveDate: text("goLiveDate") };
};

const fields = (form: FormData) => ({
  name: form.get("name"),
  description: form.get("description"),
  startDate: form.get("startDate"),
  goLiveDate: form.get("goLiveDate"),
});

const NOT_FOUND = "This change no longer exists.";
const refresh = (changeId: string) => {
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/changes/${changeId}`);
};

/** Start a change, then open its timeline. */
export async function createChangeAction(_prev: ChangeFormState, form: FormData): Promise<ChangeFormState> {
  const practitioner = await requirePractitioner();
  const result = validateChange(fields(form));
  if (!result.ok) return { errors: result.errors, fieldErrors: result.fieldErrors, values: typed(form) };
  const id = await createChange(getDb(), practitioner.orgId, result.change);
  revalidatePath("/dashboard");
  redirect(`/dashboard/changes/${id}`);
}

export async function updateChangeAction(changeId: string, _prev: ChangeFormState, form: FormData): Promise<ChangeFormState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId))) return { errors: [NOT_FOUND] };
  const result = validateChange(fields(form));
  if (!result.ok) return { errors: result.errors, fieldErrors: result.fieldErrors, values: typed(form) };
  if (!(await updateChange(getDb(), practitioner.orgId, changeId, result.change))) return { errors: [NOT_FOUND], values: typed(form) };
  refresh(changeId);
  redirect(`/dashboard/changes/${changeId}`);
}

/** Delete a change. Its assessments stay, on their own. */
export async function deleteChangeAction(changeId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId))) return { error: NOT_FOUND };
  if (!(await deleteChange(getDb(), practitioner.orgId, changeId))) return { error: NOT_FOUND };
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export type AttachState = { error?: string; ok?: boolean; field?: "assessment" | "label" };

/** Add an existing assessment to the change, with an optional label such as "Baseline". */
export async function attachAssessmentAction(changeId: string, _prev: AttachState, form: FormData): Promise<AttachState> {
  const practitioner = await requirePractitioner();
  const assessmentId = String(form.get("assessment") ?? "");
  if (!isUuid(String(changeId))) return { error: NOT_FOUND };
  if (!isUuid(assessmentId)) return { error: "Choose an assessment to add.", field: "assessment" };
  const label = cleanRoundLabel(form.get("roundLabel"));
  if (label === false) return { error: "Keep the label short (60 characters at most).", field: "label" };
  if (!(await attachAssessment(getDb(), practitioner.orgId, changeId, assessmentId, label))) {
    return { error: "That assessment or change no longer exists. Reload the page." };
  }
  refresh(changeId);
  revalidatePath(`/dashboard/assessments/${assessmentId}`);
  return { ok: true };
}

export async function setRoundLabelAction(changeId: string, assessmentId: string, rawLabel: string): Promise<AttachState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId)) || !isUuid(String(assessmentId))) return { error: NOT_FOUND };
  const label = cleanRoundLabel(rawLabel);
  if (label === false) return { error: "Keep the label short (60 characters at most)." };
  if (!(await setRoundLabel(getDb(), practitioner.orgId, changeId, assessmentId, label))) return { error: NOT_FOUND };
  refresh(changeId);
  return { ok: true };
}

/** Take an assessment out of the change. Nothing is deleted. */
export async function detachAssessmentAction(changeId: string, assessmentId: string): Promise<AttachState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId)) || !isUuid(String(assessmentId))) return { error: NOT_FOUND };
  if (!(await detachAssessment(getDb(), practitioner.orgId, changeId, assessmentId))) return { error: NOT_FOUND };
  refresh(changeId);
  revalidatePath(`/dashboard/assessments/${assessmentId}`);
  return { ok: true };
}
