/**
 * Changes: one initiative and the assessments run for it. Every function
 * takes the practitioner's organization id and only reads or changes rows in
 * that organization, for the change and for every assessment it touches.
 * A change holds nothing about respondents; response counts come from the
 * same count the dashboard shows.
 */
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, change } from "@/db/schema";
import type { ChangeInput } from "@/lib/changes/validate";

const responses = sql<number>`(select count(*) from "response" r where r."assessment_id" = "assessment"."id")`.mapWith(Number);

export async function listChanges(db: Db, orgId: string) {
  return db
    .select({
      id: change.id,
      name: change.name,
      startDate: change.startDate,
      goLiveDate: change.goLiveDate,
      assessments: sql<number>`(select count(*) from "assessment" a where a."change_id" = "change"."id" and a."org_id" = "change"."org_id")`.mapWith(Number),
    })
    .from(change)
    .where(eq(change.orgId, orgId))
    .orderBy(desc(change.startDate), asc(change.name));
}

export async function createChange(db: Db, orgId: string, input: ChangeInput): Promise<string> {
  const [row] = await db.insert(change).values({ orgId, ...input }).returning({ id: change.id });
  return row.id;
}

export async function updateChange(db: Db, orgId: string, id: string, input: ChangeInput) {
  const updated = await db
    .update(change)
    .set(input)
    .where(and(eq(change.orgId, orgId), eq(change.id, id)))
    .returning({ id: change.id });
  return updated.length > 0;
}

/** Delete a change. Its assessments stay, on their own again. */
export async function deleteChange(db: Db, orgId: string, id: string) {
  const deleted = await db
    .delete(change)
    .where(and(eq(change.orgId, orgId), eq(change.id, id)))
    .returning({ id: change.id });
  return deleted.length > 0;
}

export type ChangeAssessment = {
  id: string;
  name: string;
  status: "draft" | "open" | "closed";
  round: number;
  roundLabel: string | null;
  createdAt: Date;
  closeAt: Date | null;
  responses: number;
};

/** A change and its assessments, oldest first, or null if not in this organization. */
export async function getChange(db: Db, orgId: string, id: string) {
  const [row] = await db
    .select()
    .from(change)
    .where(and(eq(change.orgId, orgId), eq(change.id, id)));
  if (!row) return null;
  const assessments: ChangeAssessment[] = await db
    .select({
      id: assessment.id,
      name: assessment.name,
      status: assessment.status,
      round: assessment.round,
      roundLabel: assessment.roundLabel,
      createdAt: assessment.createdAt,
      closeAt: assessment.closeAt,
      responses,
    })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.changeId, id)))
    .orderBy(asc(assessment.createdAt), asc(assessment.name));
  return { ...row, assessments };
}

/** Assessments in the organization that don't belong to a change yet. */
export async function listUnattachedAssessments(db: Db, orgId: string) {
  return db
    .select({ id: assessment.id, name: assessment.name, round: assessment.round })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), isNull(assessment.changeId)))
    .orderBy(desc(assessment.createdAt), asc(assessment.name));
}

/** The change an assessment belongs to, for a link back to it. */
export async function getAssessmentChange(db: Db, orgId: string, assessmentId: string) {
  const [row] = await db
    .select({ id: change.id, name: change.name, roundLabel: assessment.roundLabel })
    .from(assessment)
    .innerJoin(change, and(eq(change.id, assessment.changeId), eq(change.orgId, orgId)))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  return row ?? null;
}

async function ownsChange(db: Db, orgId: string, changeId: string) {
  const [row] = await db
    .select({ id: change.id })
    .from(change)
    .where(and(eq(change.orgId, orgId), eq(change.id, changeId)));
  return Boolean(row);
}

/**
 * Put an assessment in a change (or move it to another), with an optional
 * label for its place in it. Both must be in this organization.
 */
export async function attachAssessment(db: Db, orgId: string, changeId: string, assessmentId: string, roundLabel: string | null) {
  if (!(await ownsChange(db, orgId, changeId))) return false;
  const updated = await db
    .update(assessment)
    .set({ changeId, roundLabel })
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)))
    .returning({ id: assessment.id });
  return updated.length > 0;
}

/** Change an attached assessment's label. */
export async function setRoundLabel(db: Db, orgId: string, changeId: string, assessmentId: string, roundLabel: string | null) {
  const updated = await db
    .update(assessment)
    .set({ roundLabel })
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId), eq(assessment.changeId, changeId)))
    .returning({ id: assessment.id });
  return updated.length > 0;
}

/** Take an assessment out of its change. It stays, on its own. */
export async function detachAssessment(db: Db, orgId: string, changeId: string, assessmentId: string) {
  const updated = await db
    .update(assessment)
    .set({ changeId: null, roundLabel: null })
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId), eq(assessment.changeId, changeId)))
    .returning({ id: assessment.id });
  return updated.length > 0;
}
