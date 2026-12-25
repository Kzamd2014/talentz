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
 *   singling anyone out (mayReplace).
 * - While an assessment is open, figures move only in steps: once shown, they
 *   stay until 5 or more new responses have come in and every shown group has
 *   moved by 0 or 5 or more (the share-link rule). So comparing the page
 *   before and after one person answers shows nothing about their answers.
 *   The figures last shown are stored in the same snapshot column, unfrozen.
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, type FrozenResults, template } from "@/db/schema";
import { settleLinks, type ThemeLink, themeLinks } from "@/lib/scoring/links";
import { ANONYMITY_FLOOR, commentMayShow, commentWritersToShow, discloseGroups, enoughNewToRepublish, type GroupFigures, mayReplace, passesFloor, safeShift } from "@/lib/privacy/floor";
import type { Scores } from "@/lib/scoring/score";
import { type Theme, themeComments } from "@/lib/themes/keywords";
import { commentLanguage } from "@/lib/i18n/detect";
import { countResponses, freezeTime, isFinished, loadResponses, storeSnapshot } from "./response-data";
import { offeredLanguages } from "./translations";

export type GroupResult = GroupFigures;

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
      /**
       * The survey was offered in several languages, so comments in a language
       * with fewer than 5 writers are left out. Says only that the rule
       * applies, never whether any were left out or in which language.
       */
      commentsByLanguage?: true;
      /** Keyword themes from all comments (no AI). */
      themes: Theme[];
      groups: GroupResult[];
      /**
       * Responses that came in after these figures were shown, not counted in
       * them yet: they show once there are 5 or more of them. Absent when 0.
       */
      behind?: number;
      items: { id: string; text: string; competencyId: string | null }[];
      /**
       * Which sections move together, for everyone, as words only. Empty with
       * too few people (enoughForLinks). Absent on snapshots from before this
       * was worked out: those aren't taken again, as that would skip mayShowNew.
       */
      links?: ThemeLink[];
    };

/**
 * Bump when the shape of Results or how they are worked out changes, so older
 * snapshots are taken again. 2: group figures leave out statements that could
 * be worked out by subtraction (statementsToWithhold).
 */
export const RESULTS_VERSION = 2;

type Owned = {
  id: string;
  name: string;
  kind: "competency" | "pulse" | null;
  status: string;
  closeAt: Date | null;
  frozenAt: Date | null;
  frozen: FrozenResults | null;
};
type Shown = Exclude<Results, { state: "not-found" }>;
type Ready = Extract<Shown, { state: "ready" }>;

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
  if (!isFinished(owned, now)) {
    const { results, fresh, snapshot } = await currentResults(db, owned);
    // Store what is shown now, so the next read compares against it.
    if (fresh && results.state === "ready") {
      if (!(await storeSnapshot(db, owned.id, owned, snapshot, null))) return getResults(db, orgId, assessmentId);
    }
    return results;
  }

  // The name is the practitioner's label and may be changed; the figures may not.
  if (owned.frozen?.version === RESULTS_VERSION && owned.frozenAt) {
    return { ...(owned.frozen.results as Shown), name: owned.name, frozenAt: owned.frozenAt.toISOString() };
  }
  const current = await currentResults(db, owned);
  let { results } = current;
  // Retention may have deleted the comments since an older snapshot was taken:
  // keep that snapshot's comments and themes rather than lose them.
  if (owned.frozen && owned.commentsDeletedAt && results.state === "ready") {
    const old = owned.frozen.results as Partial<Ready>;
    results = { ...results, comments: old.comments ?? [], themes: old.themes ?? [] };
  }
  const frozenAt = freezeTime(owned, now);
  const snapshot: FrozenResults = { ...current.snapshot, results };
  // Only the first reader stores it, so two at once can't disagree.
  if (!(await storeSnapshot(db, owned.id, owned, snapshot, frozenAt))) return getResults(db, orgId, assessmentId);
  return { ...results, frozenAt: frozenAt.toISOString() };
}

const figureCounts = (r: Ready) => ({
  total: r.responses,
  groups: new Map(r.groups.flatMap((g) => (g.shown ? [[g.name, g.scores.responses] as const] : []))),
});

/** Ratings per statement, for everyone and each shown group. */
const ratedCounts = (r: Ready, itemId: string) => ({
  total: rated(r.scores, itemId),
  groups: new Map(r.groups.flatMap((g) => (g.shown ? [[g.name, rated(g.scores, itemId)] as const] : []))),
});
const rated = (scores: Scores, itemId: string) =>
  scores.competencies.flatMap((c) => c.items).find((i) => i.itemId === itemId)?.rated ?? 0;

/** Every count a reader of these figures is shown: the total, each shown group, and ratings per statement overall and per shown group. */
export function shownCounts(r: Ready): Record<string, number> {
  const out: Record<string, number> = { total: r.responses };
  const add = (prefix: string, scores: Scores) => {
    for (const c of scores.competencies) for (const i of c.items) out[`${prefix}item:${i.itemId}`] = i.rated;
  };
  add("", r.scores);
  for (const g of r.groups) {
    if (!g.shown) continue;
    out[`group:${g.name}`] = g.scores.responses;
    add(`group:${g.name}|`, g.scores);
  }
  return out;
}

/**
 * Whether figures worked out now may replace ones already shown:
 * - 5 or more new responses since the figures shown last;
 * - the total, each group shown both times and everyone outside them each
 *   moved by 0 or 5 or more, and the same for each statement's ratings
 *   (mayReplace);
 * - every count shown now moved by 0 or 5 or more since it was last shown,
 *   even if it was hidden in between (`seen`): a group shown at 5, hidden,
 *   then shown at 6 would give one person's ratings.
 */
export function mayShowNew(before: Ready, after: Ready, seen: Record<string, number> = shownCounts(before)): boolean {
  if (!enoughNewToRepublish(after.responses - before.responses)) return false;
  if (!mayReplace(figureCounts(before), figureCounts(after))) return false;
  if (!after.items.every((i) => mayReplace(ratedCounts(before, i.id), ratedCounts(after, i.id)))) return false;
  return Object.entries(shownCounts(after)).every(([key, n]) => seen[key] === undefined || safeShift(n - seen[key]));
}

/**
 * Results as they are now (`fresh`), unless figures were shown before (while
 * open, or at an earlier close) and too few answers have come in since: then
 * those figures stay, with how many responses they leave out. `snapshot` is
 * what to store: the figures, every count shown so far, and the responses
 * they were worked out from (both server-only).
 */
async function currentResults(db: Db, owned: Owned): Promise<{ results: Shown; fresh: boolean; snapshot: FrozenResults }> {
  const { results, included, linkCounts, commentWriters } = await computeResults(db, owned);
  const stored = owned.frozen;
  const held = stored?.version === RESULTS_VERSION ? (stored.results as Shown) : null;
  const seen = stored?.seen ?? (held?.state === "ready" ? shownCounts(held) : {});
  const fresh = (): { results: Shown; fresh: boolean; snapshot: FrozenResults } => {
    if (results.state !== "ready") return { results, fresh: true, snapshot: { version: RESULTS_VERSION, results } };
    const { links, counts } = settleLinks(
      { links: (held?.state === "ready" && held.links) || [], counts: Object.fromEntries(Object.entries(seen).filter(([key]) => key.startsWith("link:"))) },
      { links: results.links ?? [], counts: linkCounts },
      safeShift,
    );
    const shown: Ready = { ...results, links };
    return { results: shown, fresh: true, snapshot: { version: RESULTS_VERSION, results: shown, seen: { ...seen, ...shownCounts(shown), ...counts }, included, ...(commentWriters ? { commentWriters } : {}) } };
  };
  if (held?.state !== "ready" || results.state !== "ready") return fresh();
  if (mayShowNew(held, results, seen)) return fresh();
  const behind = results.responses - held.responses;
  const figures: Ready = { ...held, name: owned.name };
  delete figures.behind;
  return {
    results: behind > 0 ? { ...figures, behind } : figures,
    fresh: false,
    snapshot: {
      version: RESULTS_VERSION,
      results: held,
      seen,
      ...(stored?.included ? { included: stored.included } : {}),
      ...(stored?.commentWriters ? { commentWriters: stored.commentWriters } : {}),
    },
  };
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
async function computeResults(
  db: Db,
  owned: Owned,
): Promise<{ results: Shown; included: string[]; linkCounts: Record<string, number>; commentWriters?: Record<string, string[]> }> {
  const counted = await countResponses(db, owned.id);
  if (!passesFloor(counted)) return { results: { state: "locked", name: owned.name, responses: counted, needed: ANONYMITY_FLOOR }, included: [], linkCounts: {} };

  const { competencies, items, responses, answers } = await loadResponses(db, owned.id);
  // Count what was loaded: a response submitted after the count is in the figures too.
  const total = responses.length;
  const { scores, groups } = discloseGroups(competencies, items, responses);

  const questionText = new Map(items.map((i) => [i.id, i.text]));
  const order = new Map(items.map((i, n) => [i.id, n]));
  const offered = await offeredLanguages(db, owned.id);
  // Once the rule has applied it stays, whatever happens to the translations.
  const byLanguage = offered.length > 1 || Boolean(owned.frozen?.commentWriters);
  const written = answers.filter((a) => a.comment);
  const tagged = byLanguage ? written.map((a) => ({ responseId: a.responseId, language: commentLanguage(a.comment!) })) : [];
  const commentWriters = byLanguage ? commentWritersToShow(tagged, commentsSeen(owned.frozen, tagged)) : undefined;
  const comments: Comment[] = written
    .filter((a) => commentShown(a, commentWriters))
    .map((a) => ({ itemId: a.itemId, question: questionText.get(a.itemId) ?? "", text: a.comment! }))
    .sort((a, b) => order.get(a.itemId)! - order.get(b.itemId)! || a.text.localeCompare(b.text));

  // Only statements whose own score shows count toward a link.
  const rated = new Set(scores.competencies.flatMap((c) => c.items).filter((i) => !i.suppressed).map((i) => i.itemId));
  const showable = items.filter((i) => rated.has(i.id));

  const { links, counts: linkCounts } = themeLinks(competencies, showable, responses);

  const results: Shown = {
    state: "ready",
    name: owned.name,
    sectionLabel: owned.kind === "competency" ? "competency" : owned.kind === "pulse" ? "theme" : "section",
    responses: total,
    scores,
    comments,
    ...(byLanguage ? { commentsByLanguage: true as const } : {}),
    themes: themeComments(comments),
    groups,
    items: items.filter((i) => i.type === "rating").map(({ id, text, competencyId }) => ({ id, text, competencyId })),
    links,
  };
  return { results, included: responses.map((r) => r.id), linkCounts, commentWriters };
}

/** Whose comments have been shown already. Before a second language was offered, that was everyone in the figures. */
function commentsSeen(frozen: FrozenResults | null, comments: { responseId: string; language: string }[]): Record<string, string[]> {
  if (!frozen?.included || frozen.commentWriters) return frozen?.commentWriters ?? {};
  const seen = new Set(frozen.included);
  const writers: Record<string, string[]> = {};
  for (const c of comments) {
    if (seen.has(c.responseId) && !writers[c.language]?.includes(c.responseId)) (writers[c.language] ??= []).push(c.responseId);
  }
  return writers;
}

/** Whether a comment may show. No list means the survey is in one language, so the rule doesn't apply. */
export function commentShown(a: { responseId: string; comment?: string | null }, writers: Record<string, string[]> | undefined): boolean {
  if (!a.comment || !writers) return Boolean(a.comment);
  return commentMayShow({ responseId: a.responseId, language: commentLanguage(a.comment) }, writers);
}
