"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { addTranslation, draftTranslation, removeTranslation, saveTranslation, setSurveyLanguage } from "@/lib/data/translations";
import { isLanguageCode, LANGUAGES } from "@/lib/i18n/languages";
import { isUuid } from "@/lib/ids";

export type LanguageState = { message?: string; error?: string };

const GONE = "This assessment or language no longer exists.";
const PICK = "Choose a language from the list.";
const FIXED = "The survey has opened, so the language of its questions can't change.";
const LOCKED = "People can already answer in this language, or the survey has closed, so it can't change.";

const refresh = (id: string) => revalidatePath(`/dashboard/assessments/${id}`, "layout");

/** Say which language the questions are written in. */
export async function setLanguageAction(assessmentId: string, _previous: LanguageState, formData: FormData): Promise<LanguageState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: GONE };
  const language = formData.get("language");
  if (!isLanguageCode(language)) return { error: PICK };
  const result = await setSurveyLanguage(getDb(), practitioner.orgId, assessmentId, language);
  if (result === "not-found") return { error: GONE };
  if (result === "not-draft") return { error: FIXED };
  refresh(assessmentId);
  return { message: `Saved. The questions are in ${LANGUAGES[language].english}.` };
}

/** Start translating into another language, then go to its page. */
export async function addLanguageAction(assessmentId: string, _previous: LanguageState, formData: FormData): Promise<LanguageState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: GONE };
  const language = formData.get("language");
  if (!isLanguageCode(language)) return { error: PICK };
  const result = await addTranslation(getDb(), practitioner.orgId, assessmentId, language);
  if (result === "not-found") return { error: GONE };
  if (result === "locked") return { error: "The survey has closed, so languages can't be added." };
  if (result === "same-language") return { error: `The questions are already in ${LANGUAGES[language].english}.` };
  refresh(assessmentId);
  redirect(`/dashboard/assessments/${assessmentId}/languages/${language}`);
}

export async function removeLanguageAction(assessmentId: string, language: string): Promise<LanguageState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId)) || !isLanguageCode(language)) return { error: GONE };
  const result = await removeTranslation(getDb(), practitioner.orgId, assessmentId, language);
  if (result === "locked") return { error: LOCKED };
  if (result !== "ok") return { error: GONE };
  refresh(assessmentId);
  redirect(`/dashboard/assessments/${assessmentId}/languages`);
}

export type TranslationSaveState = LanguageState & { errors?: Record<string, string>; reviewed?: boolean };

export type TranslationDraftState = LanguageState & { errors?: Record<string, string>; rows?: { key: string; translation: string }[] };

const DRAFT_REFUSED = {
  "not-found": GONE,
  locked: LOCKED,
  "no-ai": "Add an AI provider in Settings first.",
  "nothing-to-do": "Every line already has a translation, so there is nothing for the AI to write.",
  failed: "The AI couldn't write this just now. What you typed is saved. You can try again later, or type the translation yourself.",
} as const;

/** Save what is typed so far, then have the organization's AI fill the empty lines. Never marks anything as reviewed. */
export async function draftTranslationAction(assessmentId: string, language: string, texts: Record<string, string>): Promise<TranslationDraftState> {
  const practitioner = await requirePractitioner();
  const saved = await saveTranslationAction(assessmentId, language, texts, false);
  if (saved.error || !isLanguageCode(language)) return { error: saved.error ?? GONE, errors: saved.errors };
  const result = await draftTranslation(getDb(), practitioner.orgId, assessmentId, language);
  if (!result.ok) return { error: DRAFT_REFUSED[result.reason] };
  refresh(assessmentId);
  const n = result.drafted;
  const left = result.rows.filter((r) => !r.translation).length;
  return {
    rows: result.rows.map(({ key, translation }) => ({ key, translation })),
    message: `The AI wrote ${n === 1 ? "1 line" : `${n} lines`}${left ? ` and left ${left} empty for you to write` : ""}. Have someone fluent in ${LANGUAGES[language].english} check each one. Nobody can choose this language until you mark it as reviewed.`,
  };
}

/** Save the translation, as a draft or as reviewed (which puts it on offer). */
export async function saveTranslationAction(
  assessmentId: string,
  language: string,
  texts: Record<string, string>,
  reviewed: boolean,
): Promise<TranslationSaveState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId)) || !isLanguageCode(language)) return { error: GONE };
  const typed = typeof texts === "object" && texts !== null && !Array.isArray(texts) ? texts : {};
  const result = await saveTranslation(getDb(), practitioner.orgId, assessmentId, language, typed, reviewed === true);
  if (!result.ok) {
    if (result.reason !== "errors") return { error: result.reason === "locked" ? LOCKED : GONE };
    const n = Object.keys(result.errors).length;
    return { errors: result.errors, error: `Nothing was saved yet. ${n === 1 ? "1 line needs" : `${n} lines need`} fixing. The first one is selected.` };
  }
  refresh(assessmentId);
  return reviewed === true
    ? { reviewed: true, message: `Saved and marked as reviewed. People can choose ${LANGUAGES[language].english}.` }
    : { reviewed: false, message: "Saved as a draft. People can't choose this language until it is marked as reviewed." };
}
