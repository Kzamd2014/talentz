"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { COHORT_NAME_MAX, createCohort, deleteCohort, updateCohort } from "@/lib/data/cohorts";
import { isUuid } from "@/lib/ids";

export type CohortState = { error?: string; fieldErrors?: { name?: string; people?: string } };

/** Create a cohort, or rename one and replace its members, then show its roll-up. */
export async function saveCohortAction(_prev: CohortState, form: FormData): Promise<CohortState> {
  const practitioner = await requirePractitioner();
  const cohortId = String(form.get("cohortId") ?? "");
  const name = String(form.get("name") ?? "").trim();
  const personIds = form.getAll("people").map(String);
  if (!name) return { fieldErrors: { name: "Give the cohort a name, for example the program it is for." } };
  if (name.length > COHORT_NAME_MAX) return { fieldErrors: { name: `Use ${COHORT_NAME_MAX} characters or fewer.` } };
  if (!personIds.every(isUuid)) return { fieldErrors: { people: "Choose people from the list." } };
  const input = { name, personIds };
  const result = cohortId
    ? isUuid(cohortId)
      ? await updateCohort(getDb(), practitioner.orgId, cohortId, input)
      : ({ ok: false, reason: "not-found" } as const)
    : await createCohort(getDb(), practitioner.orgId, input);
  if (!result.ok) {
    if (result.reason === "people") return { fieldErrors: { people: "Someone you chose is no longer on the people list. Choose again." } };
    if (result.reason === "name") return { fieldErrors: { name: "Give the cohort a name." } };
    return { error: "This cohort wasn't found." };
  }
  redirect(`/dashboard/feedback/cohorts/${result.id}`);
}

export async function deleteCohortAction(cohortId: string): Promise<{ error?: string } | undefined> {
  const practitioner = await requirePractitioner();
  if (!isUuid(cohortId) || !(await deleteCohort(getDb(), practitioner.orgId, cohortId))) return { error: "This cohort wasn't found." };
  redirect("/dashboard/feedback/cohorts");
}
