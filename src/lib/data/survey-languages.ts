/**
 * The languages of a survey, for the practitioner. Like every data function,
 * each one takes the practitioner's organization id. Team surveys only.
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment } from "@/db/schema";
import { type LanguageCode, toLanguage } from "@/lib/i18n/languages";

export type SurveyLanguages = { id: string; name: string; status: "draft" | "open" | "closed"; language: LanguageCode };

const ownSurvey = (orgId: string, id: string) =>
  and(eq(assessment.orgId, orgId), eq(assessment.id, id), eq(assessment.kind, "survey"));

export async function getSurveyLanguages(db: Db, orgId: string, id: string): Promise<SurveyLanguages | null> {
  const [a] = await db
    .select({ id: assessment.id, name: assessment.name, status: assessment.status, language: assessment.language })
    .from(assessment)
    .where(ownSurvey(orgId, id));
  return a ? { ...a, language: toLanguage(a.language) } : null;
}

/** Say which language the questions are written in. Like the questions, fixed once the survey opens. */
export async function setSurveyLanguage(db: Db, orgId: string, id: string, language: LanguageCode): Promise<"saved" | "not-found" | "not-draft"> {
  const saved = await db
    .update(assessment)
    .set({ language })
    .where(and(ownSurvey(orgId, id), eq(assessment.status, "draft")))
    .returning({ id: assessment.id });
  if (saved.length) return "saved";
  return (await getSurveyLanguages(db, orgId, id)) ? "not-draft" : "not-found";
}
