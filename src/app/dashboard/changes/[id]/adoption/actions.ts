"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { type CsvProblem, type MeasureFieldErrors, parseValuesCsv, validateMeasure, validateValue } from "@/lib/adoption/validate";
import { requirePractitioner } from "@/lib/auth/session";
import { createMeasure, deleteMeasure, deleteValue, recordValues, updateMeasure } from "@/lib/data/adoption";
import { isUuid } from "@/lib/ids";

export type MeasureFormState = {
  errors?: string[];
  fieldErrors?: MeasureFieldErrors;
  values?: { name: string; unit: string; target: string };
  saved?: number;
  message?: string;
};

export type ValueFormState = {
  error?: string;
  fieldErrors?: Partial<Record<"recordedOn" | "value", string>>;
  problems?: CsvProblem[];
  /** What was typed or pasted, so a refused form keeps it. */
  typed?: { recordedOn?: string; value?: string; csv?: string };
  saved?: number;
  message?: string;
};

const text = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
};
const typedMeasure = (form: FormData) => ({ name: text(form, "name"), unit: text(form, "unit"), target: text(form, "target") });

const NO_CHANGE = "This change no longer exists.";
const NO_MEASURE = "This measure no longer exists.";
const pagePath = (changeId: string) => `/dashboard/changes/${changeId}/adoption`;
const ids = (...values: string[]) => values.every((v) => isUuid(String(v)));

export async function createMeasureAction(changeId: string, prev: MeasureFormState, form: FormData): Promise<MeasureFormState> {
  const practitioner = await requirePractitioner();
  if (!ids(changeId)) return { errors: [NO_CHANGE] };
  const result = validateMeasure(typedMeasure(form));
  if (!result.ok) return { errors: result.errors, fieldErrors: result.fieldErrors, values: typedMeasure(form), saved: prev.saved };
  if (!(await createMeasure(getDb(), practitioner.orgId, changeId, result.measure))) {
    return { errors: [NO_CHANGE], values: typedMeasure(form), saved: prev.saved };
  }
  revalidatePath(pagePath(changeId));
  return { saved: (prev.saved ?? 0) + 1, message: `${result.measure.name} was added.` };
}

export async function updateMeasureAction(changeId: string, measureId: string, _prev: MeasureFormState, form: FormData): Promise<MeasureFormState> {
  const practitioner = await requirePractitioner();
  if (!ids(changeId, measureId)) return { errors: [NO_MEASURE] };
  const result = validateMeasure(typedMeasure(form));
  if (!result.ok) return { errors: result.errors, fieldErrors: result.fieldErrors, values: typedMeasure(form) };
  if (!(await updateMeasure(getDb(), practitioner.orgId, changeId, measureId, result.measure))) {
    return { errors: [NO_MEASURE], values: typedMeasure(form) };
  }
  revalidatePath(pagePath(changeId));
  redirect(`${pagePath(changeId)}?done=saved`);
}

export async function deleteMeasureAction(changeId: string, measureId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!ids(changeId, measureId)) return { error: NO_MEASURE };
  if (!(await deleteMeasure(getDb(), practitioner.orgId, changeId, measureId))) return { error: NO_MEASURE };
  revalidatePath(pagePath(changeId));
  redirect(`${pagePath(changeId)}?done=removed`);
}

/** Record one value typed into the form. */
export async function addValueAction(changeId: string, measureId: string, prev: ValueFormState, form: FormData): Promise<ValueFormState> {
  const practitioner = await requirePractitioner();
  if (!ids(changeId, measureId)) return { error: NO_MEASURE };
  const typed = { recordedOn: text(form, "recordedOn"), value: text(form, "value") };
  const result = validateValue(typed);
  if (!result.ok) return { fieldErrors: result.errors, typed, saved: prev.saved };
  if ((await recordValues(getDb(), practitioner.orgId, changeId, measureId, [result.row])) === null) return { error: NO_MEASURE, typed, saved: prev.saved };
  revalidatePath(pagePath(changeId));
  const on = new Date(`${result.row.recordedOn}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });
  return { saved: (prev.saved ?? 0) + 1, message: `Saved ${result.row.value.toLocaleString("en")} for ${on}.` };
}

/** Record values pasted from a spreadsheet. If any line is wrong, nothing is saved and each bad line is listed. */
export async function pasteValuesAction(changeId: string, measureId: string, prev: ValueFormState, form: FormData): Promise<ValueFormState> {
  const practitioner = await requirePractitioner();
  if (!ids(changeId, measureId)) return { error: NO_MEASURE };
  const csv = text(form, "csv");
  const { rows, problems } = parseValuesCsv(csv);
  if (problems.length) return { problems, typed: { csv }, saved: prev.saved };
  if (rows.length === 0) return { error: "Paste at least one line: a date, then a value.", typed: { csv }, saved: prev.saved };
  if ((await recordValues(getDb(), practitioner.orgId, changeId, measureId, rows)) === null) return { error: NO_MEASURE, typed: { csv }, saved: prev.saved };
  revalidatePath(pagePath(changeId));
  return { saved: (prev.saved ?? 0) + 1, message: `Saved ${rows.length} ${rows.length === 1 ? "value" : "values"}.` };
}

export async function deleteValueAction(changeId: string, measureId: string, valueId: string): Promise<{ error?: string; ok?: boolean }> {
  const practitioner = await requirePractitioner();
  if (!ids(changeId, measureId, valueId)) return { error: "This value no longer exists." };
  if (!(await deleteValue(getDb(), practitioner.orgId, changeId, measureId, valueId))) return { error: "This value no longer exists." };
  revalidatePath(pagePath(changeId));
  return { ok: true };
}
