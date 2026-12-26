/**
 * The one loader of an assessment's responses and answers, shared by every
 * results reader (surveys in results.ts, 360s in feedback-results.ts, manager
 * team views in team-results.ts). Readers decide what may be shown with
 * src/lib/privacy/floor.ts; this file only loads, and stores snapshots.
 *
 * Nothing here is exported to pages: only the readers above import it.
 */
import { and, asc, count, eq, inArray, isNotNull, isNull, lt, type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { answer, assessment, competency, type FrozenResults, invite, item, response } from "@/db/schema";
import type { AskedExtra } from "@/lib/privacy/extras";
import type { ScoringAnswer, ScoringCompetency } from "@/lib/scoring/score";

export type LoadedItem = { id: string; text: string; type: "rating" | "comment" | "recommend" | "choice"; competencyId: string | null };
export type LoadedAnswer = ScoringAnswer & { responseId: string };
/** One response with its answers. `groupTag` is the survey group, or the rater group for a 360. */
export type LoadedResponse = { id: string; groupTag: string | null; answers: ScoringAnswer[] };
export type Loaded = {
  competencies: ScoringCompetency[];
  items: LoadedItem[];
  responses: LoadedResponse[];
  /** Every answer, in one list, for comments and themes. */
  answers: LoadedAnswer[];
};

/**
 * The response count a practitioner may see beside an assessment. For an
 * ongoing survey, only those already in its results: a live count would move
 * when one person answers. Table names are written out: inside the subquery,
 * Drizzle would otherwise render both ids as a bare "id".
 */
export const visibleResponses = sql<number>`case when "assessment"."ongoing"
  then coalesce(case when "assessment"."frozen_results"->'results'->>'state' = 'ready' then ("assessment"."frozen_results"->'results'->>'responses')::int end, 0)
  else (select count(*) from "response" r where r."assessment_id" = "assessment"."id") end`.mapWith(Number);

const inScope = (assessmentId: string, before?: string) =>
  and(eq(response.assessmentId, assessmentId), before ? lt(response.submittedOn, before) : undefined);

/** How many responses an assessment has. Readers check this against the floor before loading anything else. */
export async function countResponses(db: Db, assessmentId: string, before?: string): Promise<number> {
  const [{ total }] = await db.select({ total: count() }).from(response).where(inScope(assessmentId, before));
  return total;
}

/** The groups given to anyone invited, whether or not they answered. */
export async function invitedGroups(db: Db, assessmentId: string): Promise<string[]> {
  const rows = await db.selectDistinct({ group: invite.groupTag }).from(invite).where(and(eq(invite.assessmentId, assessmentId), isNotNull(invite.groupTag)));
  return rows.map((r) => r.group!);
}

/** Sections, statements, responses and answers of one assessment. Callers have already checked the organization. `before` leaves out responses dated that day or later. */
export async function loadResponses(db: Db, assessmentId: string, before?: string): Promise<Loaded> {
  const comps = await db
    .select({ id: competency.id, name: competency.name, targetLevel: competency.targetLevel })
    .from(competency)
    .where(eq(competency.assessmentId, assessmentId))
    .orderBy(asc(competency.position));
  const items = await db
    .select({ id: item.id, text: item.text, type: item.type, competencyId: item.competencyId })
    .from(item)
    .where(eq(item.assessmentId, assessmentId))
    .orderBy(asc(item.position));
  const rows = await db
    .select({ id: response.id, groupTag: response.groupTag })
    .from(response)
    .where(inScope(assessmentId, before));
  const answers = await db
    .select({ responseId: answer.responseId, itemId: answer.itemId, rating: answer.rating, dontKnow: answer.dontKnow, comment: answer.comment })
    .from(answer)
    .innerJoin(response, eq(response.id, answer.responseId))
    .where(inScope(assessmentId, before));

  // A response submitted between the two queries has answers but no row: leave it out everywhere.
  const byResponse = new Map<string, ScoringAnswer[]>(rows.map((r) => [r.id, []]));
  const known = answers.filter((a) => byResponse.has(a.responseId));
  for (const { responseId, ...a } of known) byResponse.get(responseId)!.push(a);
  return {
    competencies: comps.map((c) => ({ ...c, targetLevel: c.targetLevel === null ? null : Number(c.targetLevel) })),
    items,
    responses: rows.map((r) => ({ ...r, answers: byResponse.get(r.id)! })),
    answers: known,
  };
}

/**
 * The recommend and choice questions of an assessment, with every answer
 * given. Callers show only what
 * src/lib/privacy/extras.ts lets through. Nothing is loaded when there are none.
 */
export async function loadExtras(db: Db, assessmentId: string): Promise<{ question: AskedExtra; picks: { responseId: string; choice: number }[] }[]> {
  const questions = await db
    .select({ id: item.id, type: item.type, text: item.text, options: item.options })
    .from(item)
    .where(and(eq(item.assessmentId, assessmentId), inArray(item.type, ["recommend", "choice"])))
    .orderBy(asc(item.position));
  if (!questions.length) return [];
  const rows = await db
    .select({ responseId: answer.responseId, itemId: answer.itemId, choice: answer.choice })
    .from(answer)
    .innerJoin(response, eq(response.id, answer.responseId))
    .where(and(eq(response.assessmentId, assessmentId), isNotNull(answer.choice)));
  return questions.map(({ id, type, text, options }) => ({
    question: type === "choice" ? { id, text, type, options: options ?? [] } : { id, text, type: "recommend" },
    picks: rows.filter((r) => r.itemId === id).map((r) => ({ responseId: r.responseId, choice: r.choice! })),
  }));
}

/** Whether an assessment has stopped taking answers: closed, or open past its close date. */
export function isFinished(a: { status: string; closeAt: Date | null }, now = new Date()): boolean {
  return a.status === "closed" || (a.status === "open" && a.closeAt !== null && a.closeAt <= now);
}

/** When results freeze: a close date that passed counts from that date; a manual close from now. */
export function freezeTime(a: { status: string; closeAt: Date | null; frozenAt: Date | null }, now = new Date()): Date {
  return a.frozenAt ?? (a.status === "open" && a.closeAt ? a.closeAt : now);
}

/**
 * Store a results snapshot, but only if the row still holds what the caller
 * read, so two readers at once can't store different figures. Returns false
 * when someone else got there first: the caller reads again.
 *
 * - `frozenAt` set: the frozen snapshot of a finished assessment. The row must
 *   still have the freeze time the caller read (or none).
 * - `frozenAt` null: the figures last shown while the assessment is open. The
 *   row must still be unfrozen.
 * - Either way, when freezing for the first time or while open, the row must
 *   still hold the snapshot the caller read: an open reader may have shown
 *   newer figures since, and the new ones are checked against those.
 * - Freezing for the first time also needs the assessment to have finished
 *   still: someone may have moved its close date since the caller read it.
 */
export async function storeSnapshot(
  db: Db,
  assessmentId: string,
  read: { frozenAt: Date | null; frozen: FrozenResults | null },
  snapshot: FrozenResults,
  frozenAt: Date | null,
): Promise<boolean> {
  const sameSnapshot = read.frozen
    ? sql`${assessment.frozenResults} = ${JSON.stringify(read.frozen)}::jsonb`
    : isNull(assessment.frozenResults);
  const where: SQL | undefined =
    frozenAt && read.frozenAt
      ? and(eq(assessment.id, assessmentId), eq(assessment.resultsFrozenAt, read.frozenAt))
      : and(eq(assessment.id, assessmentId), isNull(assessment.resultsFrozenAt), sameSnapshot);
  // Stored times can be finer than the milliseconds a caller read.
  const finished =
    frozenAt && !read.frozenAt
      ? sql`(${assessment.status} = 'closed' or date_trunc('milliseconds', ${assessment.closeAt}) <= ${frozenAt.toISOString()}::timestamptz)`
      : undefined;
  const stored = await db
    .update(assessment)
    .set(frozenAt ? { frozenResults: snapshot, resultsFrozenAt: frozenAt } : { frozenResults: snapshot })
    .where(and(where, finished))
    .returning({ id: assessment.id });
  return stored.length > 0;
}
