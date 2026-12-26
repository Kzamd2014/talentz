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
 * - A group or statement that would show for the first time is also checked
 *   against every earlier reading (src/lib/privacy/history.ts), and stays
 *   withheld if comparing them could single out fewer than 5 people.
 * - An ongoing survey (src/lib/survey/ongoing.ts) follows the same steps, but
 *   an answer isn't looked at until its quarter is over, and nothing here says
 *   how many are waiting: not while locked, not beside the figures.
 * - Recommend scores and single-choice questions follow their own rules
 *   (src/lib/privacy/extras.ts): each response is counted in them once.
 */
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, type FrozenResults, type FrozenTeamResults, template } from "@/db/schema";
import { ANONYMITY_FLOOR, commentMayShow, commentWritersToShow, discloseGroups, enoughNewToRepublish, type GroupFigures, mayHaveEarlier, mayReplace, passesFloor, safeShift } from "@/lib/privacy/floor";
import { discloseExtra, type ExtraFigure, type ExtraReadings, nextBatch } from "@/lib/privacy/extras";
import { holdBackNew, onlyAsShown, type Reading, readingOf, safeBeside } from "@/lib/privacy/history";
import { settleLinks, type ThemeLink, themeLinks } from "@/lib/scoring/links";
import { quarterOf, RELEASED_ON } from "@/lib/survey/ongoing";
import type { Scores } from "@/lib/scoring/score";
import { type Theme, themeComments } from "@/lib/themes/keywords";
import { commentLanguage } from "@/lib/i18n/detect";
import { countResponses, freezeTime, invitedGroups, isFinished, loadExtras, loadResponses, storeSnapshot } from "./response-data";
import { rewriteResponses } from "./rewrite";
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
      /** An ongoing survey: `responses` is always 0 here, whatever came in. */
      ongoing?: true;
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
      /** An ongoing survey: `responses` counts only those in these figures, and `behind` is never given. */
      ongoing?: true;
      items: { id: string; text: string; competencyId: string | null }[];
      /**
       * Which sections move together, for everyone, as words only. Empty with
       * too few people (enoughForLinks). Absent on snapshots from before this
       * was worked out: those aren't taken again, as that would skip mayShowNew.
       */
      links?: ThemeLink[];
      /** Recommend scores and single-choice questions, for everyone only. Absent when the survey has none. */
      extras?: ExtraFigure[];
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
  frozenTeams: FrozenTeamResults | null;
  ongoing: boolean;
};
type Shown = Exclude<Results, { state: "not-found" }>;
type Ready = Extract<Shown, { state: "ready" }>;

export async function getResults(db: Db, orgId: string, assessmentId: string, now = new Date()): Promise<Results> {
  const [owned] = await db
    .select({
      id: assessment.id,
      name: assessment.name,
      kind: template.kind,
      status: assessment.status,
      closeAt: assessment.closeAt,
      frozenAt: assessment.resultsFrozenAt,
      frozen: assessment.frozenResults,
      frozenTeams: assessment.frozenTeamResults,
      commentsDeletedAt: assessment.commentsDeletedAt,
      assessmentKind: assessment.kind,
      ongoing: assessment.ongoing,
    })
    .from(assessment)
    .leftJoin(template, eq(template.id, assessment.templateId))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  // 360 feedback has its own reader with rater-group rules (src/lib/data/feedback-results.ts),
  // so no survey reader (team views, share links, the API, AI, exploring) ever shows a 360.
  if (!owned || owned.assessmentKind === "feedback_360") return { state: "not-found" };

  if (!isFinished(owned, now)) {
    // Left frozen by a reopen that didn't finish: storing would never work.
    if (owned.frozenAt) return getResults(db, orgId, assessmentId, (await unfreezeIfOpen(db, assessmentId)) ? now : new Date());
    const { results, fresh, snapshot } = await withExtras(db, owned, await currentResults(db, owned, now), now);
    // Store what is shown now, so the next read compares against it.
    if (fresh && results.state === "ready") {
      if (!(await store(db, owned, snapshot, null))) return getResults(db, orgId, assessmentId, now);
    }
    return results;
  }

  // The name is the practitioner's label and may be changed; the figures may not.
  if (owned.frozen?.version === RESULTS_VERSION && owned.frozenAt) {
    return { ...(owned.frozen.results as Shown), name: owned.name, frozenAt: owned.frozenAt.toISOString() };
  }
  const current = await withExtras(db, owned, await currentResults(db, owned, now), now);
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
  if (!(await store(db, owned, snapshot, frozenAt))) return getResults(db, orgId, assessmentId, now);
  return { ...results, frozenAt: frozenAt.toISOString() };
}

/**
 * Store what is shown. Responses in an ongoing survey's results no longer
 * need their quarter, so in the same transaction they all get the same date.
 */
async function store(db: Db, owned: Owned, snapshot: FrozenResults, frozenAt: Date | null): Promise<boolean> {
  const included = snapshot.included ?? [];
  if (!owned.ongoing || !included.length) return storeSnapshot(db, owned.id, owned, snapshot, frozenAt);
  return db.transaction(async (tx) => {
    if (!(await storeSnapshot(tx as unknown as Db, owned.id, owned, snapshot, frozenAt))) return false;
    // Rewritten together, answers too, or how they are stored would still tell the quarters apart.
    // storeSnapshot has locked the assessment, so no one can be sending answers meanwhile.
    await rewriteResponses(tx as unknown as Db, included, RELEASED_ON);
    return true;
  });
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

type Current = { results: Shown; fresh: boolean; snapshot: FrozenResults };

/**
 * Add the recommend and choice questions. An ordinary survey counts them when
 * it closes. One that stays open does so whenever enough new people are in its
 * figures. Everyone is counted once (nextBatch), so after a reopening the
 * figures stay, unless enough new people answered to have figures of their own.
 */
async function withExtras(db: Db, owned: Owned, current: Current, now: Date): Promise<Current> {
  const { results, snapshot } = current;
  if (results.state !== "ready" || !snapshot.included) return current;
  const asked = await loadExtras(db, owned.id);
  if (!asked.length) return current;
  let readings: ExtraReadings = owned.frozen?.extras ?? { read: [], figures: [] };
  const finished = isFinished(owned, now);
  const batch = owned.ongoing || finished ? nextBatch(snapshot.included, readings.read, finished) : null;
  if (batch) {
    const figures = asked.map(({ question, picks }): ExtraFigure => {
      const figure = discloseExtra(question, picks.filter((p) => batch.has(p.responseId)).map((p) => p.choice), batch.size);
      const last = readings.figures.find((f) => f.id === question.id);
      // Figures about earlier people beat none about the latest.
      return figure.state === "withheld" && last?.state === "ready" ? last : figure;
    });
    readings = { read: [...readings.read, ...batch], figures };
  }
  const extras = asked.map(
    ({ question: { id, text, type } }): ExtraFigure => readings.figures.find((f) => f.id === id) ?? { id, text, type, state: owned.ongoing ? "collecting" : "waiting" },
  );
  return { ...current, results: { ...results, extras }, snapshot: { ...snapshot, results: { ...(snapshot.results as Ready), extras }, extras: readings } };
}

/**
 * Results as they are now (`fresh`), unless figures were shown before (while
 * open, or at an earlier close) and too few answers have come in since: then
 * those figures stay, with how many responses they leave out. `snapshot` is
 * what to store: the figures, every count shown so far, and the responses
 * they were worked out from (both server-only).
 */
async function currentResults(db: Db, owned: Owned, now: Date): Promise<Current> {
  const stored = owned.frozen;
  const past = await earlierReadings(db, owned);
  const { results, included, linkCounts, commentWriters, reading, itemIds } = await computeResults(db, owned, now, { past });
  // Figures shown by an earlier version are worked out again from the same
  // responses, so an update never lets in the one or two that came since.
  const held =
    stored?.version === RESULTS_VERSION
      ? (stored.results as Shown)
      : stored?.included?.length
        ? (await computeResults(db, owned, now, { only: new Set(stored.included), past, again: true })).results
        : null;
  // Nothing says which responses those figures counted, and more have come in: they can only stay.
  const before = stored?.results as Partial<Ready> | undefined;
  if (before?.state === "ready" && before.scores && !stored!.included && results.state === "ready" && before.responses !== results.responses) {
    const kept = { ...results, comments: [], themes: [], groups: [], links: [], ...before, name: owned.name } as Ready;
    const behind = results.responses - kept.responses;
    return { results: behind > 0 && !owned.ongoing ? { ...kept, behind } : kept, fresh: false, snapshot: { ...stored!, version: RESULTS_VERSION, results: kept } };
  }
  const seen = stored?.seen ?? (held?.state === "ready" ? shownCounts(held) : {});
  const fresh = (): Current => {
    if (results.state !== "ready") return { results, fresh: true, snapshot: { version: RESULTS_VERSION, results } };
    const { links, counts } = settleLinks(
      { links: (held?.state === "ready" && held.links) || [], counts: Object.fromEntries(Object.entries(seen).filter(([key]) => key.startsWith("link:"))) },
      { links: results.links ?? [], counts: linkCounts },
      safeShift,
    );
    const shown: Ready = { ...results, links };
    return { results: shown, fresh: true, snapshot: { version: RESULTS_VERSION, results: shown, seen: { ...seen, ...shownCounts(shown), ...counts }, included, ...(reading && !owned.ongoing ? { history: [...past, reading].map(withoutPieces) } : {}), ...(commentWriters ? { commentWriters } : {}) } };
  };
  if (held?.state !== "ready" || results.state !== "ready") return fresh();
  if (mayShowNew(held, results, seen) && reading && safeBeside(past, reading, itemIds)) return fresh();
  const behind = results.responses - held.responses;
  const figures: Ready = { ...held, name: owned.name };
  delete figures.behind;
  return {
    results: behind > 0 && !owned.ongoing ? { ...figures, behind } : figures,
    fresh: false,
    snapshot: {
      version: RESULTS_VERSION,
      results: held,
      seen,
      ...(stored?.included ? { included: stored.included } : {}),
      ...(past.length ? { history: past.map(withoutPieces) } : {}),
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

/** Clear the freeze only if the survey is open right now. Returns whether it was. */
async function unfreezeIfOpen(db: Db, assessmentId: string): Promise<boolean> {
  const open = await db
    .update(assessment)
    .set({ resultsFrozenAt: null })
    .where(sql`${assessment.id} = ${assessmentId} and ${assessment.status} = 'open' and (${assessment.closeAt} is null or ${assessment.closeAt} > clock_timestamp())`)
    .returning({ id: assessment.id });
  return open.length > 0;
}

/** The team pieces are kept with the team figures, so they are never stored twice. */
const withoutPieces = (r: Reading): Reading => ({ responses: r.responses, items: r.items, ...(r.incomplete ? { incomplete: true as const } : {}) });

/** Results from the responses as they are now. */
async function computeResults(
  db: Db,
  owned: Owned,
  now: Date,
  /** Earlier readings to check against; `only` some responses; `again` for the last reading's own figures, worked out once more. */
  { past = [], only, again }: { past?: Reading[]; only?: Set<string>; again?: boolean } = {},
): Promise<{
  results: Shown;
  included: string[];
  linkCounts: Record<string, number>;
  commentWriters?: Record<string, string[]>;
  /** What these figures would add to the history. */
  reading?: Reading;
  itemIds: string[];
}> {
  const ongoing = owned.ongoing ? { ongoing: true as const } : {};
  // While an ongoing survey runs, answers from the current quarter don't exist yet as far as results go.
  const before = owned.ongoing && !isFinished(owned, now) ? quarterOf(now) : undefined;
  const counted = await countResponses(db, owned.id, before);
  if (!passesFloor(counted))
    return {
      results: { state: "locked", name: owned.name, responses: owned.ongoing ? 0 : counted, needed: ANONYMITY_FLOOR, ...ongoing },
      included: [],
      linkCounts: {},
      itemIds: [],
    };

  const loaded = await loadResponses(db, owned.id, before);
  const { competencies, items } = loaded;
  const responses = only ? loaded.responses.filter((r) => only.has(r.id)) : loaded.responses;
  const answers = only ? loaded.answers.filter((a) => only.has(a.responseId)) : loaded.answers;
  // Count what was loaded: a response submitted after the count is in the figures too.
  const total = responses.length;
  const itemIds = items.filter((i) => i.type === "rating").map((i) => i.id);
  const last = past.at(-1);
  const { scores, groups, shown } = discloseGroups(competencies, items, responses, (would) =>
    again && last ? onlyAsShown(last, would, itemIds) : holdBackNew(past, responses, itemIds, would),
  );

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
    groups: await withInvitedGroups(db, owned.id, groups),
    ...ongoing,
    items: items.filter((i) => i.type === "rating").map(({ id, text, competencyId }) => ({ id, text, competencyId })),
    links,
  };
  return { results, included: responses.map((r) => r.id), linkCounts, commentWriters, reading: readingOf(past, responses, itemIds, shown), itemIds };
}

/**
 * Hidden groups are named, so a group with no answers yet is named as well:
 * otherwise one appearing in the list would show that someone in it answered.
 */
async function withInvitedGroups(db: Db, assessmentId: string, groups: GroupFigures[]): Promise<GroupFigures[]> {
  const named = new Set(groups.map((g) => g.name));
  const others = (await invitedGroups(db, assessmentId)).filter((name) => !named.has(name));
  return [...groups, ...others.map((name) => ({ name, shown: false as const }))].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * What has been shown so far, as counts. Figures stored before the history was
 * kept give one reading, worked out from their own responses. If there may
 * have been others before it, it is marked incomplete.
 *
 * An ongoing survey has no groups, so `seen` is enough, and no history is kept:
 * counts per batch could show which batch someone answered in.
 */
export async function earlierReadings(db: Db, owned: Pick<Owned, "id" | "ongoing" | "frozen" | "frozenTeams">): Promise<Reading[]> {
  const stored = owned.frozen;
  if (owned.ongoing) return [];
  // Manager teams' figures count as shown too. Without a record of which, nothing new may show.
  const teams = owned.frozenTeams;
  const unknownTeams = Boolean(teams && !teams.readings && Object.values(teams.teams).some((t) => (t as { figures?: unknown } | null)?.figures));
  if (stored?.history) {
    return stored.history.map((r, i) => ({
      ...r,
      pieces: teams?.readings?.find((s) => s.at === i)?.pieces,
      ...(unknownTeams ? { incomplete: true as const } : {}),
    }));
  }
  const held = stored?.results as Partial<Ready> | undefined;
  if (held?.state !== "ready" || !held.scores) return [];
  const { items, responses } = await loadResponses(db, owned.id);
  const itemIds = items.filter((i) => i.type === "rating").map((i) => i.id);
  const included = stored!.included ? new Set(stored!.included) : null;
  const shown = new Map(
    (held.groups ?? []).flatMap((g) => {
      if (!g.shown) return [];
      const rated = new Set(g.scores.competencies.flatMap((c) => c.items).filter((i) => !i.suppressed).map((i) => i.itemId));
      return [[g.name, new Set(itemIds.filter((id) => !rated.has(id)))] as const];
    }),
  );
  const counted = included ? responses.filter((r) => included.has(r.id)) : responses;
  const reading = readingOf([], counted, itemIds, shown);
  return [unknownTeams || mayHaveEarlier(counted.length) ? { ...reading, incomplete: true } : reading];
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
