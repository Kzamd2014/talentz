"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { addCodes, MAX_CODES, MAX_CODES_AT_ONCE, withdrawUnusedCodes } from "@/lib/data/access-codes";
import { recordActivity } from "@/lib/data/activity";
import { isUuid } from "@/lib/ids";

export type CodesState = {
  error?: string;
  /** The new codes, shown once. Talentz keeps only their hashes. */
  codes?: string[];
  withdrawn?: number;
};

const paths = (id: string) => {
  revalidatePath(`/dashboard/assessments/${id}`);
  revalidatePath(`/dashboard/assessments/${id}/people`);
};

const REFUSED = {
  "not-found": "This assessment no longer exists.",
  closed: "This survey is closed. Reopen it to add codes.",
  "feedback-360": "360 feedback raters are chosen by name, so they always get an email link.",
  "too-many": `A survey can have at most ${MAX_CODES} codes. Withdraw unused ones first.`,
  "bad-count": `Choose between 1 and ${MAX_CODES_AT_ONCE} codes.`,
} as const;

/** Make access codes for people without email. */
export async function addCodesAction(assessmentId: string, _previous: CodesState, formData: FormData): Promise<CodesState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: REFUSED["not-found"] };
  const n = Number(formData.get("count"));
  const group = String(formData.get("group") ?? "");
  const result = await addCodes(getDb(), practitioner.orgId, assessmentId, n, group);
  if (!result.ok) return { error: REFUSED[result.reason] };
  await recordActivity(getDb(), practitioner, "access_codes_added", { assessmentId });
  paths(assessmentId);
  return { codes: result.codes };
}

/** Withdraw every unused code, for lost or spare cards. */
export async function withdrawCodesAction(assessmentId: string): Promise<CodesState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: REFUSED["not-found"] };
  const withdrawn = await withdrawUnusedCodes(getDb(), practitioner.orgId, assessmentId);
  if (withdrawn === null) return { error: REFUSED["not-found"] };
  if (withdrawn > 0) await recordActivity(getDb(), practitioner, "access_codes_withdrawn", { assessmentId });
  paths(assessmentId);
  return { withdrawn };
}
