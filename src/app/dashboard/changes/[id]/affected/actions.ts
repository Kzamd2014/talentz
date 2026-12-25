"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { ASPECTS, type Aspect, type ImpactFieldErrors, validateImpact } from "@/lib/affected/validate";
import { requirePractitioner } from "@/lib/auth/session";
import { createImpact, deleteImpact, type SaveImpactResult, updateImpact } from "@/lib/data/change-impacts";
import { isUuid } from "@/lib/ids";

export type ImpactValues = Record<"group" | "people" | "before" | "after" | Aspect, string>;
export type ImpactFormState = {
  errors?: string[];
  fieldErrors?: ImpactFieldErrors;
  /** What was typed, so a refused form keeps it. */
  values?: ImpactValues;
  /** Bumped after each add, so the form clears. */
  saved?: number;
  message?: string;
};

const FIELDS = ["group", "people", "before", "after", ...ASPECTS.map((a) => a.key)] as const;
const typed = (form: FormData) =>
  Object.fromEntries(FIELDS.map((f) => [f, typeof form.get(f) === "string" ? String(form.get(f)) : ""])) as ImpactValues;

const NOT_FOUND = "This change no longer exists.";
const GONE = "This group is no longer recorded.";
const pagePath = (changeId: string) => `/dashboard/changes/${changeId}/affected`;

function refresh(changeId: string) {
  revalidatePath(pagePath(changeId));
  revalidatePath("/dashboard/changes/load");
}

function refused(result: Exclude<SaveImpactResult, "saved">, missing: string, form: FormData): ImpactFormState {
  if (result === "missing") return { errors: [missing], values: typed(form) };
  const taken = "This group is already recorded for this change. Edit it in the table instead.";
  return { errors: [taken], fieldErrors: { group: taken }, values: typed(form) };
}

/** Record how a change affects one more group. */
export async function createImpactAction(changeId: string, prev: ImpactFormState, form: FormData): Promise<ImpactFormState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId))) return { errors: [NOT_FOUND] };
  const checked = validateImpact(typed(form));
  if (!checked.ok) return { errors: checked.errors, fieldErrors: checked.fieldErrors, values: typed(form), saved: prev.saved };
  const result = await createImpact(getDb(), practitioner.orgId, changeId, checked.impact);
  if (result !== "saved") return { ...refused(result, NOT_FOUND, form), saved: prev.saved };
  refresh(changeId);
  return { saved: (prev.saved ?? 0) + 1, message: `${checked.impact.group} was added.` };
}

export async function updateImpactAction(changeId: string, impactId: string, _prev: ImpactFormState, form: FormData): Promise<ImpactFormState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId)) || !isUuid(String(impactId))) return { errors: [GONE] };
  const checked = validateImpact(typed(form));
  if (!checked.ok) return { errors: checked.errors, fieldErrors: checked.fieldErrors, values: typed(form) };
  const result = await updateImpact(getDb(), practitioner.orgId, changeId, impactId, checked.impact);
  if (result !== "saved") return refused(result, GONE, form);
  refresh(changeId);
  redirect(`${pagePath(changeId)}?done=saved`);
}

export async function deleteImpactAction(changeId: string, impactId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId)) || !isUuid(String(impactId))) return { error: GONE };
  if (!(await deleteImpact(getDb(), practitioner.orgId, changeId, impactId))) return { error: GONE };
  refresh(changeId);
  redirect(`${pagePath(changeId)}?done=removed`);
}
