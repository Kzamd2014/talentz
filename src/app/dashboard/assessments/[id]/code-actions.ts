"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { addCodes, MAX_CODES, MAX_CODES_AT_ONCE, replaceUnusedCodes, withdrawUnusedCodes } from "@/lib/data/access-codes";
import { recordActivity } from "@/lib/data/activity";
import { getSurveyLanguages } from "@/lib/data/translations";
import { DEFAULT_LANGUAGE, type LanguageCode } from "@/lib/i18n/languages";
import { isUuid } from "@/lib/ids";
import { codeSheet, type CodeSheet } from "@/lib/invites/code-sheet";

export type CodesState = {
  error?: string;
  /** The new codes as printable cards, shown once. Talentz keeps only their hashes. */
  sheet?: CodeSheet;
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
  ongoing: "Ongoing surveys can't use access codes: the number used would show when someone answers.",
  "too-many": `A survey can have at most ${MAX_CODES} codes. Withdraw unused ones first.`,
  "bad-count": `Choose between 1 and ${MAX_CODES_AT_ONCE} codes.`,
  none: "There are no unused codes to replace.",
} as const;

/** What goes on every card: the survey's name, and the languages people can choose, its own first. */
async function onCards(orgId: string, assessmentId: string): Promise<{ name: string; languages: LanguageCode[] }> {
  const survey = await getSurveyLanguages(getDb(), orgId, assessmentId);
  if (!survey) return { name: "", languages: [DEFAULT_LANGUAGE] };
  return { name: survey.name, languages: [survey.language, ...survey.translations.filter((t) => t.ready).map((t) => t.language)] };
}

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
  const batchGroup = group.trim().slice(0, 80) || null;
  return {
    sheet: await codeSheet(
      await onCards(practitioner.orgId, assessmentId),
      result.codes.map((code) => ({ code, group: batchGroup })),
    ),
  };
}

/** A new sheet for a lost one: unused codes are withdrawn and the same number made again. */
export async function replaceCodesAction(assessmentId: string): Promise<CodesState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: REFUSED["not-found"] };
  const result = await replaceUnusedCodes(getDb(), practitioner.orgId, assessmentId);
  if (!result.ok) return { error: REFUSED[result.reason] };
  await recordActivity(getDb(), practitioner, "access_codes_withdrawn", { assessmentId });
  await recordActivity(getDb(), practitioner, "access_codes_added", { assessmentId });
  paths(assessmentId);
  return { sheet: await codeSheet(await onCards(practitioner.orgId, assessmentId), result.codes) };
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
