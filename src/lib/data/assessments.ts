/**
 * Assessment queries. Every function takes the practitioner's organization id
 * and only ever reads or changes rows in that organization. Pages and actions
 * get the id from requirePractitioner(), never from the browser.
 */
import { and, asc, desc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment } from "@/db/schema";

export async function listAssessments(db: Db, orgId: string) {
  return db
    .select({
      id: assessment.id,
      name: assessment.name,
      status: assessment.status,
      round: assessment.round,
      createdAt: assessment.createdAt,
    })
    .from(assessment)
    .where(eq(assessment.orgId, orgId))
    .orderBy(desc(assessment.createdAt), asc(assessment.name));
}

/** One assessment, or null if it doesn't exist in this organization. */
export async function getAssessment(db: Db, orgId: string, id: string) {
  const [row] = await db
    .select()
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, id)));
  return row ?? null;
}

/** Rename an assessment. Returns false if it doesn't exist in this organization. */
export async function renameAssessment(
  db: Db,
  orgId: string,
  id: string,
  name: string,
) {
  const updated = await db
    .update(assessment)
    .set({ name })
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, id)))
    .returning({ id: assessment.id });
  return updated.length > 0;
}

/** Delete an assessment. Returns false if it doesn't exist in this organization. */
export async function deleteAssessment(db: Db, orgId: string, id: string) {
  const deleted = await db
    .delete(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, id)))
    .returning({ id: assessment.id });
  return deleted.length > 0;
}
