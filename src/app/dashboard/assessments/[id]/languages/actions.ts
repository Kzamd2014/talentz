"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { setSurveyLanguage } from "@/lib/data/survey-languages";
import { isLanguageCode, LANGUAGES } from "@/lib/i18n/languages";
import { isUuid } from "@/lib/ids";

export type LanguageState = { message?: string; error?: string };

const GONE = "This assessment no longer exists.";
const FIXED = "The survey has opened, so its languages can't change.";

/** Say which language the questions are written in. */
export async function setLanguageAction(assessmentId: string, _previous: LanguageState, formData: FormData): Promise<LanguageState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: GONE };
  const language = formData.get("language");
  if (!isLanguageCode(language)) return { error: "Choose a language from the list." };
  const result = await setSurveyLanguage(getDb(), practitioner.orgId, assessmentId, language);
  if (result === "not-found") return { error: GONE };
  if (result === "not-draft") return { error: FIXED };
  revalidatePath(`/dashboard/assessments/${assessmentId}`, "layout");
  return { message: `Saved. People will see this survey in ${LANGUAGES[language].english}.` };
}
