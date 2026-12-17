/**
 * Results for the practitioner, with the anonymity floor enforced here on the
 * server. This is the only place results are read: pages never query
 * responses or answers themselves.
 *
 * - Fewer than ANONYMITY_FLOOR responses: only the count is returned. No
 *   scores, comments or groups are even loaded.
 * - Each group breakdown is shown only when the group passes the floor, and
 *   when doing so can't expose a smaller set by subtraction (groupsToShow).
 * - Comments are returned only with the overall results, never per group,
 *   and sorted by text so their order says nothing about who wrote them.
 * - Once an assessment stops taking answers (closed, or its close date has
 *   passed), its results are frozen: the first read stores a snapshot and
 *   every later read returns it, with `frozenAt`. Reopening keeps the
 *   snapshot: its figures stay until new answers can replace them without
 *   singling anyone out (safeToUpdate).
 */
import { and, asc, count, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { answer, assessment, competency, type FrozenResults, item, response, template } from "@/db/schema";
import {
  ANONYMITY_FLOOR,
  groupsToShow,
  isRating,
  safeToUpdate,
  type Scores,
  type ScoringAnswer,
  type ScoringResponse,
  score,
  statementsToWithhold,
} from "@/lib/scoring/score";
import { type Theme, themeComments } from "@/lib/themes/keywords";

export type GroupResult = { name: string; shown: true; scores: Scores } | { name: string; shown: false };

export type Comment = { itemId: string; question: string; text: string };

export type Results =
  | { state: "not-found" }
  | {
      state: "locked";
      name: string;
      responses: number;
      needed: number;
      /** When the results were frozen (ISO time). Only present once frozen. */
      frozenAt?: string;
    }
  | {
      state: "ready";
      /** When the results were frozen (ISO time). Only present once frozen. */
      frozenAt?: string;
      name: string;
      /** What the template calls its sections: "competency", "theme", or "section" for a blank start. */
      sectionLabel: "competency" | "theme" | "section";
      responses: number;
      scores: Scores;
      comments: Comment[];
      /** Keyword themes from all comments (no AI). */
      themes: Theme[];
      groups: GroupResult[];
      items: { id: string; text: string; competencyId: string | null }[];
    };

/** The single guard: true only when a set of responses may be shown. */
export const passesFloor = (responses: number) => responses >= ANONYMITY_FLOOR;

/**
 * Bump when the shape of Results or how they are worked out changes, so older
 * snapshots are taken again. 2: group figures leave out statements that could
 * be worked out by subtraction (statementsToWithhold).
 */
export const RESULTS_VERSION = 2;

type Owned = { id: string; name: string; kind: "competency" | "pulse" | null };
type Shown = Exclude<Results, { state: "not-found" }>;

export async function getResults(db: Db, orgId: string, assessmentId: string): Promise<Results> {
  const [owned] = await db
    .select({
      id: assessment.id,
      name: assessment.name,
      kind: template.kind,
      status: assessment.status,
      closeAt: assessment.closeAt,
      frozenAt: assessment.resultsFrozenAt,
      frozen: assessment.frozenResults,
      commentsDeletedAt: assessment.commentsDeletedAt,
      assessmentKind: assessment.kind,
    })
    .from(assessment)
    .leftJoin(template, eq(template.id, assessment.templateId))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  // 360 feedback has its own reader with rater-group rules (src/lib/data/feedback-results.ts),
  // so no survey reader (team views, share links, the API, AI, exploring) ever shows a 360.
  if (!owned || owned.assessmentKind === "feedback_360") return { state: "not-found" };

  const now = new Date();
  const finished = owned.status === "closed" || (owned.status === "open" && owned.closeAt !== null && owned.closeAt <= now);
  if (!finished) return currentResults(db, owned);

  // The name is the practitioner's label and may be changed; the figures may not.
  if (owned.frozen?.version === RESULTS_VERSION && owned.frozenAt) {
    return { ...(owned.frozen.results as Shown), name: owned.name, frozenAt: owned.frozenAt.toISOString() };
  }
  let results = await currentResults(db, owned);
  // Retention may have deleted the comments since an older snapshot was taken:
  // keep that snapshot's comments and themes rather than lose them.
  if (owned.frozen && owned.commentsDeletedAt && results.state === "ready") {
    const old = owned.frozen.results as Partial<Extract<Shown, { state: "ready" }>>;
    results = { ...results, comments: old.comments ?? [], themes: old.themes ?? [] };
  }
  // A close date that passed counts from that date; a manual close from now.
  const frozenAt = owned.frozenAt ?? (owned.status === "open" && owned.closeAt ? owned.closeAt : now);
  const snapshot: FrozenResults = { version: RESULTS_VERSION, results };
  // Only the first reader stores it, so two at once can't disagree.
  const [stored] = await db
    .update(assessment)
    .set({ frozenResults: snapshot, resultsFrozenAt: frozenAt })
    .where(
      owned.frozenAt
        ? and(eq(assessment.id, owned.id), eq(assessment.resultsFrozenAt, owned.frozenAt))
        : and(eq(assessment.id, owned.id), isNull(assessment.resultsFrozenAt)),
    )
    .returning({ id: assessment.id });
  if (!stored) return getResults(db, orgId, assessmentId);
  return { ...results, frozenAt: frozenAt.toISOString() };
}

const figureCounts = (r: Extract<Shown, { state: "ready" }>) => ({
  total: r.responses,
  groups: new Map(r.groups.flatMap((g) => (g.shown ? [[g.name, g.scores.responses] as const] : []))),
});

/**
 * Results as they are now, unless this survey was closed before and too few
 * answers have changed since: then the figures from that close stay.
 */
async function currentResults(db: Db, owned: Owned & { frozen: FrozenResults | null }): Promise<Shown> {
  const results = await computeResults(db, owned);
  const held = owned.frozen?.version === RESULTS_VERSION ? (owned.frozen.results as Shown) : null;
  if (held?.state !== "ready" || results.state !== "ready") return results;
  return safeToUpdate(figureCounts(held), figureCounts(results)) ? results : { ...held, name: owned.name };
}

/**
 * Unfreeze, for reopening. Callers have already checked the
 * organization. Both snapshots stay: people have seen these figures, and
 * currentResults compares against them. The team snapshot stays too: managers may have seen it, and
 * teamSnapshot compares against it when the survey closes again.
 */
export async function unfreezeResults(db: Db, assessmentId: string) {
  await db
    .update(assessment)
    .set({ resultsFrozenAt: null })
    .where(eq(assessment.id, assessmentId));
}

/** Results from the responses as they are now. */
async function computeResults(db: Db, owned: Owned): Promise<Shown> {
  const assessmentId = owned.id;

  const [{ total }] = await db.select({ total: count() }).from(response).where(eq(response.assessmentId, assessmentId));
  if (!passesFloor(total)) return { state: "locked", name: owned.name, responses: total, needed: ANONYMITY_FLOOR };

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
  const responses = await db
    .select({ id: response.id, groupTag: response.groupTag })
    .from(response)
    .where(eq(response.assessmentId, assessmentId));
  const answers = await db
    .select({
      responseId: answer.responseId,
      itemId: answer.itemId,
      rating: answer.rating,
      dontKnow: answer.dontKnow,
      comment: answer.comment,
    })
    .from(answer)
    .innerJoin(response, eq(response.id, answer.responseId))
    .where(eq(response.assessmentId, assessmentId));

  const byResponse = new Map<string, ScoringAnswer[]>(responses.map((r) => [r.id, []]));
  for (const { responseId, ...a } of answers) byResponse.get(responseId)?.push(a);
  const scoring: ScoringResponse[] = responses.map((r) => ({ groupTag: r.groupTag, answers: byResponse.get(r.id)! }));

  const competencies = comps.map((c) => ({ ...c, targetLevel: c.targetLevel === null ? null : Number(c.targetLevel) }));
  const scoreSet = (set: ScoringResponse[]) => score(competencies, items, set, ANONYMITY_FLOOR);

  const sizes = new Map<string | null, number>();
  for (const r of scoring) sizes.set(r.groupTag, (sizes.get(r.groupTag) ?? 0) + 1);
  const shown = groupsToShow(sizes);
  // Per statement, leave out ratings that could be worked out by subtraction (see statementsToWithhold).
  const isRated = (a: ScoringAnswer) => !a.dontKnow && isRating(a.rating);
  const ratedIn = (set: ScoringResponse[]) => {
    const counts = new Map<string, number>();
    for (const r of set) for (const a of r.answers) if (isRated(a)) counts.set(a.itemId, (counts.get(a.itemId) ?? 0) + 1);
    return counts;
  };
  const ratingIds = items.filter((i) => i.type === "rating").map((i) => i.id);
  const withheld = statementsToWithhold(
    ratingIds,
    ratedIn(scoring),
    new Map([...shown].map((g) => [g, ratedIn(scoring.filter((r) => r.groupTag === g))])),
  );
  const groups: GroupResult[] = [...sizes.keys()]
    .filter((g): g is string => g !== null)
    .sort((a, b) => a.localeCompare(b))
    .map((name) => {
      if (!shown.has(name)) return { name, shown: false };
      const leaveOut = withheld.get(name)!;
      const set = scoring
        .filter((r) => r.groupTag === name)
        .map((r) => ({ ...r, answers: r.answers.filter((a) => !leaveOut.has(a.itemId)) }));
      return { name, shown: true, scores: scoreSet(set) };
    });

  const questionText = new Map(items.map((i) => [i.id, i.text]));
  const order = new Map(items.map((i, n) => [i.id, n]));
  const comments: Comment[] = answers
    .filter((a) => a.comment)
    .map((a) => ({ itemId: a.itemId, question: questionText.get(a.itemId) ?? "", text: a.comment! }))
    .sort((a, b) => order.get(a.itemId)! - order.get(b.itemId)! || a.text.localeCompare(b.text));

  return {
    state: "ready",
    name: owned.name,
    sectionLabel: owned.kind === "competency" ? "competency" : owned.kind === "pulse" ? "theme" : "section",
    responses: total,
    scores: scoreSet(scoring),
    comments,
    themes: themeComments(comments),
    groups,
    items: items.filter((i) => i.type === "rating").map(({ id, text, competencyId }) => ({ id, text, competencyId })),
  };
}
