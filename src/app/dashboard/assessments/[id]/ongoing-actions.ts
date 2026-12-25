"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { setOngoing } from "@/lib/data/ongoing";
import { isUuid } from "@/lib/ids";

const REFUSED = {
  "not-found": "This assessment no longer exists.",
  "not-draft": "This can only be changed before the survey opens.",
  "same-person":
    "Two addresses on the People tab go to the same person, such as kim@example.com and kim+work@example.com. Remove one first: in an ongoing survey each person can count only once.",
  scheduled: "This round is set to open by itself. Stop repeating it first.",
  "has-codes": "Ongoing surveys can't use access codes. Withdraw this survey's codes on the People tab first.",
} as const;

/** Make a draft an ongoing survey, or an ordinary one again. */
export async function setOngoingAction(assessmentId: string, on: boolean): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: REFUSED["not-found"] };
  const result = await setOngoing(getDb(), practitioner.orgId, assessmentId, on === true);
  if (result !== "ok") return { error: REFUSED[result] };
  revalidatePath(`/dashboard/assessments/${assessmentId}`);
  revalidatePath(`/dashboard/assessments/${assessmentId}/people`);
  return {};
}
