/**
 * 360 feedback results (Release 4): the only reader of a 360's answers.
 * getResults refuses 360s, so no survey view, share link, API route, team
 * view or AI call ever sees them.
 *
 * The rules, all enforced here on the server:
 * - Fewer than ANONYMITY_FLOOR rater responses: only the count. No scores,
 *   comments or groups are even loaded.
 * - Peers and Direct reports show on their own only with 5 or more
 *   responses. The manager never shows on its own, whatever its size, and
 *   neither does Others: they, and any small group, are folded into "Other
 *   raters", shown only with 5 or more responses and only beside at least one
 *   other shown group (alone it would just repeat All raters).
 * - If the responses outside the shown groups would be 1-4, or only the
 *   manager's, the smallest shown group is folded in too (setsToShow), so
 *   neither a small group nor the manager can be worked out by subtracting
 *   the others from All raters. The same check runs per statement on the
 *   ratings, and a statement only the manager rated is left out everywhere.
 * - Every figure needs 5 ratings on a statement (the item floor).
 * - Comments are never returned word for word: only keyword theme names and
 *   counts, per open question with 5 or more comments, and only with All raters.
 * - Nothing but the count while the 360 is open: figures that move with each
 *   answer would give away the latest rater's ratings.
 * - The person's own ratings are scored apart and never counted in any rater
 *   figure.
 * - Once the 360 stops taking answers its figures are frozen, like surveys,
 *   and after a reopen they stay unless no new set shows and every count
 *   (responses and per-statement ratings, in total, per set and outside the
 *   sets) has moved by 0 or 5+ (safeToReplace).
 */
import { and, asc, count, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { answer, assessment, competency, type FrozenResults, item, response, selfRating } from "@/db/schema";
import { RATER_GROUP_LABELS, type RaterGroup, readRaterGroup } from "@/lib/feedback/groups";
import {
  ANONYMITY_FLOOR,
  isRating,
  safeToUpdate,
  type Scores,
  type ScoringAnswer,
  score,
} from "@/lib/scoring/score";
import { themeComments } from "@/lib/themes/keywords";

/** Groups that may show on their own. The manager and Others never do. */
export const OWN_GROUPS = ["peer", "direct_report"] as const satisfies readonly RaterGroup[];
export const OTHER_RATERS = "other_raters";
export const OTHER_RATERS_LABEL = "Other raters";

export type FeedbackGroupKey = (typeof OWN_GROUPS)[number] | typeof OTHER_RATERS;
export type FeedbackGroup = { key: FeedbackGroupKey; label: string; scores: Scores };
/** A theme without its example comments: a name, how many comments and the matching words. */
/** `count` is null when fewer than 5 comments are in the theme. */
export type FeedbackTheme = { name: string; count: number | null; keywords: string[] };

export type FeedbackResults =
  | { state: "not-found" }
  | {
      state: "locked";
      name: string;
      responses: number;
      needed: number;
      /** True while the 360 still takes answers: figures show only once it has finished. */
      open?: boolean;
      frozenAt?: string;
    }
  | {
      state: "ready";
      name: string;
      frozenAt?: string;
      responses: number;
      /** All raters together. */
      all: Scores;
      /** Shown groups, Peers and Direct reports first, then Other raters. */
      groups: FeedbackGroup[];
      /** The person's own ratings, or null if they haven't rated themselves. */
      self: Scores | null;
      /** Keyword themes per open question. Never the comments themselves. */
      themes: { itemId: string; question: string; themes: FeedbackTheme[] }[];
      items: { id: string; text: string; competencyId: string | null }[];
    };

type Shown = Exclude<FeedbackResults, { state: "not-found" }>;

/** Bump when the shape or the rules change, so older snapshots are taken again. */
export const FEEDBACK_RESULTS_VERSION = 1;
/** Kept apart from survey snapshot versions in the same column. */
const SNAPSHOT_KIND = "feedback_360";
type Snapshot = FrozenResults & { kind?: string };

/** Which set a rater response falls in: Peers, Direct reports, or Other raters (the manager, Others and anyone else). */
export function setFor(tag: string | null): FeedbackGroupKey {
  const group = tag ? readRaterGroup(tag) : null;
  return group === "peer" || group === "direct_report" ? group : OTHER_RATERS;
}

/** One candidate set: how many responses (or ratings) it holds, and how many of those are the manager's. */
export type Candidate = { key: FeedbackGroupKey; n: number; managers: number };

/**
 * Which sets may show beside All raters. The same rule as groupsToShow, with
 * the manager added: a set shows only with 5 or more, and what is left out of
 * the shown sets must be nothing, or 5 or more that aren't all the manager's.
 * Otherwise All raters minus the shown sets would give the left-out few, or
 * the manager on their own. The smallest shown sets are left out until that
 * holds. `outside` is what is never shown in a set but counts in All raters.
 * Other raters showing alone would just repeat All raters, so it
 * needs another shown set beside it.
 */
export function setsToShow(candidates: Candidate[], outside = { n: 0, managers: 0 }): Set<FeedbackGroupKey> {
  const total = outside.n + candidates.reduce((n, c) => n + c.n, 0);
  const managers = outside.managers + candidates.reduce((n, c) => n + c.managers, 0);
  const shown = candidates
    .filter((c) => c.n >= ANONYMITY_FLOOR && c.n > c.managers)
    .sort((x, y) => x.n - y.n || x.key.localeCompare(y.key));
  const left = () => total - shown.reduce((n, c) => n + c.n, 0);
  const leftManagers = () => managers - shown.reduce((n, c) => n + c.managers, 0);
  while (shown.length && left() > 0 && (left() < ANONYMITY_FLOOR || left() === leftManagers())) shown.shift();
  if (shown.length === 1 && shown[0].key === OTHER_RATERS) shown.pop();
  return new Set(shown.map((c) => c.key));
}

const isManager = (tag: string | null) => (tag ? readRaterGroup(tag) === "manager" : false);

export async function get360Results(db: Db, orgId: string, assessmentId: string): Promise<FeedbackResults> {
  const [owned] = await db
    .select({
      id: assessment.id,
      name: assessment.name,
      status: assessment.status,
      closeAt: assessment.closeAt,
      frozenAt: assessment.resultsFrozenAt,
      frozen: assessment.frozenResults,
    })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId), eq(assessment.kind, "feedback_360")));
  if (!owned) return { state: "not-found" };
  const frozen = owned.frozen as Snapshot | null;
  const held = frozen?.kind === SNAPSHOT_KIND && frozen.version === FEEDBACK_RESULTS_VERSION ? (frozen.results as Shown) : null;

  const now = new Date();
  const finished = owned.status === "closed" || (owned.status === "open" && owned.closeAt !== null && owned.closeAt <= now);
  // No figures while answers can still come in: comparing views between two
  // answers would give the latest rater's ratings, the manager's included.
  if (!finished) {
    const [{ total }] = await db.select({ total: count() }).from(response).where(eq(response.assessmentId, owned.id));
    return { state: "locked", name: owned.name, responses: total, needed: ANONYMITY_FLOOR, open: true };
  }
  if (held && owned.frozenAt) return { ...held, name: owned.name, frozenAt: owned.frozenAt.toISOString() };

  const results = await current(db, owned, held);
  const frozenAt = owned.frozenAt ?? (owned.status === "open" && owned.closeAt ? owned.closeAt : now);
  const snapshot: Snapshot = { kind: SNAPSHOT_KIND, version: FEEDBACK_RESULTS_VERSION, results };
  const [stored] = await db
    .update(assessment)
    .set({ frozenResults: snapshot, resultsFrozenAt: frozenAt })
    .where(
      owned.frozenAt
        ? and(eq(assessment.id, owned.id), eq(assessment.resultsFrozenAt, owned.frozenAt))
        : and(eq(assessment.id, owned.id), isNull(assessment.resultsFrozenAt)),
    )
    .returning({ id: assessment.id });
  if (!stored) return get360Results(db, orgId, assessmentId);
  return { ...results, frozenAt: frozenAt.toISOString() };
}

type Ready = Extract<Shown, { state: "ready" }>;

const counts = (r: Ready) => ({
  total: r.responses,
  groups: new Map(r.groups.map((g) => [g.key as string, g.scores.responses])),
});

/** Ratings per statement, for All raters and each shown group. */
const ratedCounts = (r: Ready, itemId: string) => ({
  total: rated(r.all, itemId),
  groups: new Map(r.groups.map((g) => [g.key as string, rated(g.scores, itemId)])),
});
const rated = (scores: Scores, itemId: string) =>
  scores.competencies.flatMap((c) => c.items).find((i) => i.itemId === itemId && !i.suppressed)?.rated ?? 0;

/**
 * Whether figures worked out after a reopen may replace ones already seen.
 * No set may appear that wasn't shown before (All raters before minus the
 * sets now could single someone out), and the responses and every
 * statement's ratings, in total, in each set and outside them, must each
 * have moved by 0 or 5 or more.
 */
export function safeToReplace(before: Ready, after: Ready): boolean {
  const had = new Set(before.groups.map((g) => g.key));
  if (after.groups.some((g) => !had.has(g.key))) return false;
  if (!safeToUpdate(counts(before), counts(after))) return false;
  return after.items.every((i) => safeToUpdate(ratedCounts(before, i.id), ratedCounts(after, i.id)));
}

/** Figures as they are now, unless the 360 was closed before and too few answers have changed since. */
async function current(db: Db, owned: { id: string; name: string }, held: Shown | null): Promise<Shown> {
  const results = await compute(db, owned);
  if (held?.state !== "ready" || results.state !== "ready") return results;
  return safeToReplace(held, results) ? results : { ...held, name: owned.name };
}

async function compute(db: Db, owned: { id: string; name: string }): Promise<Shown> {
  const assessmentId = owned.id;
  const [{ total }] = await db.select({ total: count() }).from(response).where(eq(response.assessmentId, assessmentId));
  if (total < ANONYMITY_FLOOR) return { state: "locked", name: owned.name, responses: total, needed: ANONYMITY_FLOOR };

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
    .select({ responseId: answer.responseId, itemId: answer.itemId, rating: answer.rating, dontKnow: answer.dontKnow, comment: answer.comment })
    .from(answer)
    .innerJoin(response, eq(response.id, answer.responseId))
    .where(eq(response.assessmentId, assessmentId));
  const own = await db
    .select({ itemId: selfRating.itemId, rating: selfRating.rating, dontKnow: selfRating.dontKnow })
    .from(selfRating)
    .where(eq(selfRating.assessmentId, assessmentId));

  const competencies = comps.map((c) => ({ ...c, targetLevel: c.targetLevel === null ? null : Number(c.targetLevel) }));
  const byResponse = new Map<string, ScoringAnswer[]>(responses.map((r) => [r.id, []]));
  for (const { responseId, ...a } of answers) byResponse.get(responseId)?.push(a);

  const raters = responses.map((r) => ({ set: setFor(r.groupTag), manager: isManager(r.groupTag), answers: byResponse.get(r.id)! }));
  const KEYS: FeedbackGroupKey[] = [...OWN_GROUPS, OTHER_RATERS];
  const shown = setsToShow(
    KEYS.map((key) => {
      const set = raters.filter((r) => r.set === key);
      return { key, n: set.length, managers: set.filter((r) => r.manager).length };
    }),
  );

  // Per statement, the same rule on the ratings themselves: people choosing
  // "Don't know" can leave a set with few ratings, or only the manager's.
  const isRated = (a: ScoringAnswer) => !a.dontKnow && isRating(a.rating);
  const ratingIds = items.filter((i) => i.type === "rating").map((i) => i.id);
  const keepFor = new Map<string, Set<FeedbackGroupKey>>();
  const allOnlyManager = new Set<string>();
  for (const itemId of ratingIds) {
    const rated = raters.filter((r) => r.answers.some((a) => a.itemId === itemId && isRated(a)));
    if (rated.length > 0 && rated.every((r) => r.manager)) allOnlyManager.add(itemId);
    keepFor.set(
      itemId,
      setsToShow(
        [...shown].map((key) => {
          const set = rated.filter((r) => r.set === key);
          return { key, n: set.length, managers: set.filter((r) => r.manager).length };
        }),
        // Ratings outside the shown sets count in All raters only.
        { n: rated.filter((r) => !shown.has(r.set)).length, managers: rated.filter((r) => !shown.has(r.set) && r.manager).length },
      ),
    );
  }
  const scoreSet = (set: { answers: ScoringAnswer[] }[], keep: (itemId: string) => boolean): Scores =>
    score(
      competencies,
      items,
      set.map((r) => ({ groupTag: null, answers: r.answers.filter((a) => keep(a.itemId)) })),
      ANONYMITY_FLOOR,
    );
  const groups: FeedbackGroup[] = KEYS.filter((g) => shown.has(g)).map((key) => ({
    key,
    label: key === OTHER_RATERS ? OTHER_RATERS_LABEL : RATER_GROUP_LABELS[key],
    scores: scoreSet(
      raters.filter((r) => r.set === key),
      (itemId) => keepFor.get(itemId)?.has(key) ?? true,
    ),
  }));

  const self = own.length
    ? score(competencies, items, [{ groupTag: null, answers: own.map((a) => ({ ...a, comment: null })) }])
    : null;

  const themes = items
    .filter((i) => i.type === "comment")
    .map((i) => {
      const comments = answers
        .filter((a) => a.itemId === i.id && a.comment?.trim())
        .map((a) => ({ itemId: i.id, question: i.text, text: a.comment! }));
      // A question's themes show only with 5 or more comments: a theme named from one comment can point to its writer.
      if (comments.length < ANONYMITY_FLOOR) return { itemId: i.id, question: i.text, themes: [] };
      return {
        itemId: i.id,
        question: i.text,
        // A count under 5 is left out too: "1 comment" about a named person narrows down who wrote it.
        themes: themeComments(comments).map(({ name, count: n, keywords }) => ({ name, count: n >= ANONYMITY_FLOOR ? n : null, keywords })),
      };
    })
    .filter((q) => q.themes.length > 0);

  return {
    state: "ready",
    name: owned.name,
    responses: total,
    all: scoreSet(raters, (itemId) => !allOnlyManager.has(itemId)),
    groups,
    self,
    themes,
    items: items.filter((i) => i.type === "rating").map(({ id, text, competencyId }) => ({ id, text, competencyId })),
  };
}
