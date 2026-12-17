/**
 * Assessment queries. Every function takes the practitioner's organization id
 * and only ever reads or changes rows in that organization. Pages and actions
 * get the id from requirePractitioner(), never from the browser.
 */
import { and, asc, count, desc, eq, getTableColumns, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, item, raterSuggestion } from "@/db/schema";
import { getResults, unfreezeResults } from "./results";

export async function listAssessments(db: Db, orgId: string) {
  return db
    .select({
      id: assessment.id,
      name: assessment.name,
      status: assessment.status,
      round: assessment.round,
      createdAt: assessment.createdAt,
      // Table names written out: inside the subquery, Drizzle would otherwise
      // render both ids as a bare "id" and compare the response with itself.
      responses: sql<number>`(select count(*) from "response" r where r."assessment_id" = "assessment"."id")`.mapWith(Number),
    })
    .from(assessment)
    .where(eq(assessment.orgId, orgId))
    .orderBy(desc(assessment.createdAt), asc(assessment.name));
}

// The frozen results snapshot is read only through getResults, never with the assessment.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { frozenResults: _frozen, ...assessmentColumns } = getTableColumns(assessment);

/** One assessment, or null if it doesn't exist in this organization. */
export async function getAssessment(db: Db, orgId: string, id: string) {
  const [row] = await db
    .select(assessmentColumns)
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

/** Whether an assessment is accepting answers right now. */
export function isAcceptingAnswers(a: { status: string; closeAt: Date | null }, now = new Date()) {
  return a.status === "open" && !(a.closeAt && a.closeAt <= now);
}

export type StatusChange = "open" | "close" | "reopen";
export type StatusResult = "ok" | "not-found" | "not-allowed" | "no-questions" | "data-deleted";

/**
 * Open a draft (its questions are then fixed), close an open assessment, or
 * reopen a closed one. Reopening clears a close date that has passed.
 */
export async function changeAssessmentStatus(
  db: Db,
  orgId: string,
  id: string,
  change: StatusChange,
): Promise<StatusResult> {
  const a = await getAssessment(db, orgId, id);
  if (!a) return "not-found";
  if (change === "open") {
    if (a.status !== "draft") return "not-allowed";
    // Until 360 results with rater-group floors exist (Release 4 task 5), a 360 can be set up but not opened.
    if (a.kind === "feedback_360") return "not-allowed";
    const [{ n }] = await db.select({ n: count() }).from(item).where(eq(item.assessmentId, id));
    if (n === 0) return "no-questions";
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    return "ok";
  }
  if (change === "close") {
    if (a.status !== "open") return "not-allowed";
    await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, id));
    // A 360's rater suggestions are only needed while it is open.
    await db.delete(raterSuggestion).where(eq(raterSuggestion.assessmentId, id));
    // Freeze the results now, so the report can't change until it is reopened.
    await getResults(db, orgId, id);
    return "ok";
  }
  if (a.status !== "closed" && !(a.status === "open" && a.closeAt && a.closeAt <= new Date())) return "not-allowed";
  // Emails or comments were deleted under the retention settings: reopening would change the results.
  const [kept] = await db
    .select({ invites: assessment.invitesDeletedAt, comments: assessment.commentsDeletedAt })
    .from(assessment)
    .where(eq(assessment.id, id));
  if (kept?.invites || kept?.comments) return "data-deleted";
  const closeAt = a.closeAt && a.closeAt <= new Date() ? null : a.closeAt;
  await db.update(assessment).set({ status: "open", closeAt }).where(eq(assessment.id, id));
  await unfreezeResults(db, id);
  return "ok";
}

/**
 * Set or clear the close date. Returns "not-found" if not in this organization.
 * On an open assessment this takes it back from a passed close date, so any
 * results frozen when that date passed are cleared (as reopening does). That
 * counts as reopening, so it is refused ("data-deleted") once emails or
 * comments were deleted under the retention settings.
 */
export async function setCloseDate(
  db: Db,
  orgId: string,
  id: string,
  closeAt: Date | null,
): Promise<"ok" | "not-found" | "data-deleted"> {
  const [a] = await db
    .select({
      status: assessment.status,
      closeAt: assessment.closeAt,
      invites: assessment.invitesDeletedAt,
      comments: assessment.commentsDeletedAt,
    })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, id)));
  if (!a) return "not-found";
  const closedByDate = a.status === "open" && a.closeAt !== null && a.closeAt <= new Date();
  if (closedByDate && (a.invites || a.comments)) return "data-deleted";
  await db.update(assessment).set({ closeAt }).where(and(eq(assessment.orgId, orgId), eq(assessment.id, id)));
  if (a.status === "open") await unfreezeResults(db, id);
  return "ok";
}
