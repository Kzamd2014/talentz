/**
 * Assessment queries. Every function takes the practitioner's organization id
 * and only ever reads or changes rows in that organization. Pages and actions
 * get the id from requirePractitioner(), never from the browser.
 */
import { and, asc, count, desc, eq, getTableColumns, gt, isNull, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, item, raterSuggestion } from "@/db/schema";
import { defaultCloseAt, latestCloseAt } from "@/lib/survey/ongoing";
import { visibleResponses } from "./response-data";
import { getResults } from "./results";

export async function listAssessments(db: Db, orgId: string) {
  return db
    .select({
      id: assessment.id,
      name: assessment.name,
      status: assessment.status,
      round: assessment.round,
      ongoing: assessment.ongoing,
      closeAt: assessment.closeAt,
      opensOn: assessment.opensOn,
      createdAt: assessment.createdAt,
      responses: visibleResponses,
    })
    .from(assessment)
    // 360s are listed in the 360 feedback area, by rater groups, not here with live response counts.
    .where(and(eq(assessment.orgId, orgId), eq(assessment.kind, "survey")))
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

/**
 * Delete a draft that never opened, with its list of people. Once it has
 * opened there may be answers, so nothing else can be deleted this way, and a
 * round due to open by itself is stopped from its repeat settings instead.
 */
export async function deleteDraftAssessment(db: Db, orgId: string, id: string): Promise<{ name: string; kind: "survey" | "feedback_360" } | null> {
  const [deleted] = await db
    .delete(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, id), eq(assessment.status, "draft"), isNull(assessment.opensOn)))
    .returning({ name: assessment.name, kind: assessment.kind });
  return deleted ?? null;
}

/** Whether an assessment is accepting answers right now. */
export function isAcceptingAnswers(a: { status: string; closeAt: Date | null }, now = new Date()) {
  return a.status === "open" && !(a.closeAt && a.closeAt <= now);
}

export type StatusChange = "open" | "close" | "reopen";
export type StatusResult = "ok" | "not-found" | "not-allowed" | "no-questions" | "data-deleted" | "ongoing" | "scheduled";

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
    // Opened by hand, its schedule would quietly end.
    if (a.opensOn) return "scheduled";
    const [{ n }] = await db.select({ n: count() }).from(item).where(eq(item.assessmentId, id));
    if (n === 0) return "no-questions";
    // An ongoing survey always has a close date, so it ends and its data is cleaned up.
    const now = new Date();
    const keepsDate = a.closeAt && a.closeAt > now && a.closeAt <= latestCloseAt(a.createdAt, null);
    const closeAt = a.ongoing && !keepsDate ? defaultCloseAt(now) : a.closeAt;
    // Only if it is still the draft that was read: it may have been made ongoing meanwhile.
    const opened = await db
      .update(assessment)
      .set({ status: "open", closeAt })
      .where(and(eq(assessment.id, id), eq(assessment.status, "draft"), eq(assessment.ongoing, a.ongoing), isNull(assessment.opensOn)))
      .returning({ id: assessment.id });
    if (!opened.length) return "not-allowed";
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
  // Closing and reopening an ongoing survey would show when a fifth answer came in.
  if (a.ongoing) return "ongoing";
  if (a.status !== "closed" && !(a.status === "open" && a.closeAt && a.closeAt <= new Date())) return "not-allowed";
  // Emails or comments were deleted under the retention settings: reopening would change the results.
  const [kept] = await db
    .select({ invites: assessment.invitesDeletedAt, comments: assessment.commentsDeletedAt })
    .from(assessment)
    .where(eq(assessment.id, id));
  if (kept?.invites || kept?.comments) return "data-deleted";
  const closeAt = a.closeAt && a.closeAt <= new Date() ? null : a.closeAt;
  // In one step, so it can never be open and frozen at once. The snapshots stay (unfreezeResults).
  await db.update(assessment).set({ status: "open", closeAt, resultsFrozenAt: null }).where(eq(assessment.id, id));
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
): Promise<"ok" | "not-found" | "data-deleted" | "ongoing-closed" | "ongoing-needs-date"> {
  const [a] = await db
    .select({
      status: assessment.status,
      closeAt: assessment.closeAt,
      invites: assessment.invitesDeletedAt,
      comments: assessment.commentsDeletedAt,
      ongoing: assessment.ongoing,
      createdAt: assessment.createdAt,
    })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, id)));
  if (!a) return "not-found";
  if (a.ongoing && a.status !== "draft") {
    const now = new Date();
    if (a.status === "closed" || (a.closeAt && a.closeAt <= now)) return "ongoing-closed";
    if (!closeAt || closeAt <= now || closeAt > latestCloseAt(a.createdAt, a.closeAt)) return "ongoing-needs-date";
    // Its results are never unfrozen, and it must still be running when the new date is saved.
    const moved = await db
      .update(assessment)
      .set({ closeAt })
      .where(and(eq(assessment.orgId, orgId), eq(assessment.id, id), eq(assessment.status, "open"), isNull(assessment.resultsFrozenAt), gt(assessment.closeAt, sql`clock_timestamp()`)))
      .returning({ id: assessment.id });
    return moved.length ? "ok" : "ongoing-closed";
  }
  const closedByDate = a.status === "open" && a.closeAt !== null && a.closeAt <= new Date();
  if (closedByDate && (a.invites || a.comments)) return "data-deleted";
  const saved = await db
    .update(assessment)
    // An open one is unfrozen in the same step (unfreezeResults).
    .set({ closeAt, resultsFrozenAt: sql`case when ${assessment.status} = 'open' then null else ${assessment.resultsFrozenAt} end` })
    // Only if it hasn't opened as an ongoing survey meanwhile: that one can't lose its close date.
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, id), or(eq(assessment.ongoing, false), eq(assessment.status, "draft"))))
    .returning({ id: assessment.id });
  if (!saved.length) return "ongoing-needs-date";
  return "ok";
}
