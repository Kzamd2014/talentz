/**
 * Whether a survey still asks the published readiness questions word for
 * word. Evidence for a published scale belongs to its exact wording, so one
 * edited, added or removed statement makes this false. Reads questions only,
 * never answers.
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, item, template } from "@/db/schema";
import { PUBLISHED_READINESS_KEY, readinessPublished } from "@/templates/readiness-published";

const PUBLISHED = readinessPublished.content.competencies
  .flatMap((c) => c.items.map((i) => i.text))
  .sort();

export async function usesPublishedQuestions(db: Db, orgId: string, assessmentId: string): Promise<boolean> {
  const rows = await db
    .select({ text: item.text })
    .from(assessment)
    .innerJoin(template, eq(template.id, assessment.templateId))
    .innerJoin(item, and(eq(item.assessmentId, assessment.id), eq(item.type, "rating")))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId), eq(template.key, PUBLISHED_READINESS_KEY)));
  const asked = rows.map((r) => r.text).sort();
  return asked.length === PUBLISHED.length && asked.every((t, n) => t === PUBLISHED[n]);
}
