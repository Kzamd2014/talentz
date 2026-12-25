/**
 * The anonymity floor: the one place that decides what may be shown. Pure; no
 * database. Readers load responses and hand them here, and show only what
 * comes back. Nothing else in src/ compares a count against ANONYMITY_FLOOR
 * (src/test/floor-guard.test.ts fails the build if it does).
 *
 * The rules, in one sentence each:
 * - Fewer than ANONYMITY_FLOOR responses: only the count (passesFloor).
 * - A group shows only with at least the floor, and what is left outside the
 *   shown groups must be none or at least the floor, or it could be worked out
 *   by subtraction (setsToShow, groupsToShow, piecesToShow, comparisonGroups).
 * - A measure is broken down by group only with the floor or more in it and
 *   outside it (measureShown). The same rule runs
 *   per statement on ratings (statementsToWithhold).
 * - 360 feedback adds the manager: a set never shows on its own if it is only
 *   the manager's, and what is left out may not be only the manager's.
 * - Figures someone has already seen are replaced only if every count moved by
 *   0 or at least the floor (mayReplace, safeShift).
 * - Figures shown for the first time are checked against every earlier reading
 *   too, not only against their own last count (src/lib/privacy/history.ts).
 * - Which themes move together is worked out for everyone only, never a
 *   group, and only with LINKS_FLOOR people (enoughForLinks). No link rests on
 *   fewer people than the floor (PEOPLE_A_LINK_SURVIVES).
 * - In a survey offered in several languages, comments in a language show only
 *   when the floor or more people commented in it (commentWritersToShow).
 * - Shared audiences (API, share links, managers) get a theme count only at
 *   the floor or above (countFor).
 */
import { isMixedLanguage } from "@/lib/i18n/detect";
import {
  isRating,
  type Scores,
  type ScoringAnswer,
  type ScoringCompetency,
  type ScoringItem,
  type ScoringResponse,
  score,
} from "@/lib/scoring/score";

/** Results built from fewer responses than this are never shown. */
export const ANONYMITY_FLOOR = 5;

/** True only when a set of responses may be shown. */
export const passesFloor = (responses: number) => responses >= ANONYMITY_FLOOR;

/**
 * Whether enough new responses have come in since figures were last published
 * to publish new ones. Today the same number as the floor, but a different
 * rule: it paces share-link refreshes, so it must not change if passesFloor does.
 */
export const enoughNewToRepublish = (newResponses: number) => newResponses >= ANONYMITY_FLOOR;

/** Whether figures from this many responses may have replaced earlier ones: the first need the floor, and so does each step. */
export const mayHaveEarlier = (responses: number) => responses >= 2 * ANONYMITY_FLOOR;

/** Fewer people than this can't say which themes move together: a few people's answers would decide it. */
export const LINKS_FLOOR = 30;
/** A link is named only if it would be with any this many people left out, so fewer than the floor can never decide it. */
export const PEOPLE_A_LINK_SURVIVES = ANONYMITY_FLOOR - 1;
export const enoughForLinks = (people: number) => people >= LINKS_FLOOR;

/** A manager who rated may take their own rating out of a figure, so it needs one more than the floor. */
export const passesFloorWithManager = (rated: number) => rated >= ANONYMITY_FLOOR + 1;

/** Whether a count moved by 0 or at least the floor, so comparing before and after singles no one out. */
export const safeShift = (moved: number) => moved === 0 || Math.abs(moved) >= ANONYMITY_FLOOR;

/** Who is looking: the practitioner sees counts as they are; shared audiences only see counts at the floor or above. */
export type Audience = "practitioner" | "shared";

/** A theme or similar count as this audience may see it: null when it is too small to show. */
export const countFor = (count: number | null, audience: Audience): number | null =>
  audience === "practitioner" ? count : count !== null && count >= ANONYMITY_FLOOR ? count : null;

/** Score a set of responses for showing: statements with fewer than the floor of ratings show no figure. */
export const scoreShown = (competencies: ScoringCompetency[], items: ScoringItem[], responses: ScoringResponse[]): Scores =>
  score(competencies, items, responses, ANONYMITY_FLOOR);

/** One candidate set: how many responses (or ratings) it holds, and how many of those are the manager's. */
export type Candidate<K extends string = string> = { key: K; n: number; managers: number };

/**
 * Which sets may show beside the total. A set shows only with the floor or
 * more (and more than the manager alone), and what is left out of the shown
 * sets must be nothing, or the floor or more that isn't all the manager's.
 * Otherwise the total minus the shown sets would give the left-out few, or the
 * manager on their own. The smallest shown sets are left out until that holds.
 * `outside` is what is never shown in a set but counts in the total. A set
 * named in `notAlone` shows only beside another shown set (alone it would just
 * repeat the total).
 */
export function setsToShow<K extends string>(
  candidates: Candidate<K>[],
  outside = { n: 0, managers: 0 },
  notAlone?: K,
): Set<K> {
  const total = outside.n + candidates.reduce((n, c) => n + c.n, 0);
  const managers = outside.managers + candidates.reduce((n, c) => n + c.managers, 0);
  const shown = candidates
    .filter((c) => c.n >= ANONYMITY_FLOOR && c.n > c.managers)
    .sort((x, y) => x.n - y.n || x.key.localeCompare(y.key));
  const left = () => total - shown.reduce((n, c) => n + c.n, 0);
  const leftManagers = () => managers - shown.reduce((n, c) => n + c.managers, 0);
  while (shown.length && left() > 0 && (left() < ANONYMITY_FLOOR || left() === leftManagers())) shown.shift();
  if (notAlone !== undefined && shown.length === 1 && shown[0].key === notAlone) shown.pop();
  return new Set(shown.map((c) => c.key));
}

/**
 * Which group breakdowns can be shown. A group is shown only with at least the
 * floor in responses, and the responses left out of shown groups (small groups
 * plus untagged responses) must be none or at least the floor too. If needed,
 * the smallest shown groups are withheld until that holds. A survey has no
 * manager, so the manager count is always 0 here on purpose.
 */
export function groupsToShow(groupSizes: Map<string | null, number>): Set<string> {
  const candidates = [...groupSizes]
    .filter((e): e is [string, number] => e[0] !== null)
    .map(([key, n]) => ({ key, n, managers: 0 }));
  return setsToShow(candidates, { n: groupSizes.get(null) ?? 0, managers: 0 });
}

/**
 * Groups for a side-by-side comparison of one grouping (the fairness check):
 * each shown group has the floor or more, and the people left out of shown
 * groups are none or the floor or more, shown together as "Other". Each row
 * is compared with everyone else, so it needs at least two rows, or the one
 * row would just be everyone. Null when no comparison can be shown.
 */
export function comparisonGroups(sizes: Map<string, number>): { shown: string[]; other: number } | null {
  const shown = groupsToShow(new Map(sizes));
  const total = [...sizes.values()].reduce((a, b) => a + b, 0);
  const other = total - [...shown].reduce((n, key) => n + (sizes.get(key) ?? 0), 0);
  if (shown.size + (other > 0 ? 1 : 0) < 2) return null;
  return { shown: [...shown].sort((a, b) => a.localeCompare(b)), other };
}

/**
 * Whether one measure (for example "high potential") may be broken down by
 * group: at least the floor of people in it and outside it, or the rows would
 * show which group each of the few is in. Groupings are only ever shown one
 * at a time, never crossed (team by gender, say), which is what keeps every
 * figure about the floor or more.
 */
export const measureShown = (inMeasure: number, total: number) => passesFloor(inMeasure) && passesFloor(total - inMeasure);

/**
 * New pieces to show, given the total and the pieces already known: each at
 * least the floor, and the left-over none or at least the floor (smallest
 * withheld first).
 */
export function piecesToShow(total: number, known: number, pieces: Map<string, number>): Set<string> {
  const candidates = [...pieces].map(([key, n]) => ({ key, n, managers: 0 }));
  const inPieces = candidates.reduce((n, c) => n + c.n, 0);
  return setsToShow(candidates, { n: total - known - inPieces, managers: 0 });
}

/**
 * Which statements to leave out of each shown group's figures. Groups that
 * pass the floor overall can still have few ratings on one statement (others
 * chose "Don't know" or skipped it), and a group's section average can stand
 * in for a statement's score. So, per statement, the same rule as
 * groupsToShow, counting ratings. Returns, per group, the statement ids to
 * leave out.
 */
export function statementsToWithhold(
  itemIds: string[],
  totalRated: Map<string, number>,
  groupRated: Map<string, Map<string, number>>,
): Map<string, Set<string>> {
  const withheld = new Map([...groupRated.keys()].map((g) => [g, new Set<string>()]));
  for (const itemId of itemIds) {
    const candidates = [...groupRated].map(([key, rated]) => ({ key, n: rated.get(itemId) ?? 0, managers: 0 }));
    const inGroups = candidates.reduce((n, c) => n + c.n, 0);
    const keep = setsToShow(candidates, { n: (totalRated.get(itemId) ?? 0) - inGroups, managers: 0 });
    for (const [g, set] of withheld) if (!keep.has(g)) set.add(itemId);
  }
  return withheld;
}

/**
 * Whose comments may show, by language, in a survey offered in several. A
 * comment shows which language its writer knows, so:
 * - a language shows only when the floor or more people wrote comments in it.
 *   The same for the survey's main language: in a team that mostly answers in
 *   Spanish, two English comments point to two people;
 * - once anyone has seen comments in a language, new writers join only when 5
 *   or more are new, so a refresh never points to the one person who has just
 *   written in it;
 * - comments whose language isn't clear never show ("x-", src/lib/i18n/detect.ts):
 *   together they could be five people in five languages.
 *
 * The answer can hold a list under the floor (seen before the survey was
 * offered in a second language): always read it with commentMayShow.
 */
export function commentWritersToShow(
  comments: { responseId: string; language: string }[],
  seenBefore: Record<string, string[]> = {},
): Record<string, string[]> {
  const writers = new Map<string, Set<string>>();
  for (const c of comments) {
    if (!isMixedLanguage(c.language)) writers.set(c.language, (writers.get(c.language) ?? new Set()).add(c.responseId));
  }
  return Object.fromEntries(
    [...writers].flatMap(([language, people]) => {
      const before = Object.hasOwn(seenBefore, language) ? seenBefore[language] : [];
      const joined = [...people].filter((id) => !before.includes(id)).length;
      if (before.length && !safeShift(joined)) return [[language, before]];
      return before.length || passesFloor(people.size) ? [[language, [...people]]] : [];
    }),
  );
}

/** Whether one comment may show, given commentWritersToShow's answer. */
export function commentMayShow(comment: { responseId: string; language: string }, writers: Record<string, string[]>): boolean {
  if (!Object.hasOwn(writers, comment.language)) return false;
  const people = writers[comment.language];
  return passesFloor(people.length) && people.includes(comment.responseId);
}

/** How many responses a set of figures was built from: in total, and per group shown. */
export type FigureCounts = { total: number; groups: Map<string, number> };

/**
 * Whether new figures may replace ones someone has already seen. The total,
 * each group shown both times, and everyone outside those groups must each
 * have moved by 0 or by at least the floor. Otherwise comparing the two, or
 * subtracting one part from another, could single out a few people.
 */
export function mayReplace(before: FigureCounts, after: FigureCounts): boolean {
  let restBefore = before.total;
  let restAfter = after.total;
  for (const [name, now] of after.groups) {
    const then = before.groups.get(name);
    if (then === undefined) continue;
    if (!safeShift(now - then)) return false;
    restBefore -= then;
    restAfter -= now;
  }
  return safeShift(after.total - before.total) && safeShift(restAfter - restBefore);
}

/** Ratings per statement in a set of responses. */
export function ratedPerStatement(set: { answers: ScoringAnswer[] }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const r of set) for (const a of r.answers) if (!a.dontKnow && isRating(a.rating)) counts.set(a.itemId, (counts.get(a.itemId) ?? 0) + 1);
  return counts;
}

export type GroupFigures = { name: string; shown: true; scores: Scores } | { name: string; shown: false };

/**
 * Figures for a survey: everyone, and each group that may show, with the
 * statements that could be worked out by subtraction left out of the group's
 * figures. The caller has already checked passesFloor for the whole set.
 * `holdBack` may leave out more, given what was shown before (history.ts).
 */
export function discloseGroups(
  competencies: ScoringCompetency[],
  items: ScoringItem[],
  responses: ScoringResponse[],
  holdBack: (shown: Map<string, Set<string>>) => Map<string, Set<string>> = (shown) => shown,
): { scores: Scores; groups: GroupFigures[]; shown: Map<string, Set<string>> } {
  const scoreSet = (set: ScoringResponse[]) => scoreShown(competencies, items, set);

  const sizes = new Map<string | null, number>();
  for (const r of responses) sizes.set(r.groupTag, (sizes.get(r.groupTag) ?? 0) + 1);
  const candidates = groupsToShow(sizes);
  const ratingIds = items.filter((i) => i.type === "rating").map((i) => i.id);
  const shown = holdBack(
    statementsToWithhold(
      ratingIds,
      ratedPerStatement(responses),
      new Map([...candidates].map((g) => [g, ratedPerStatement(responses.filter((r) => r.groupTag === g))])),
    ),
  );
  const groups: GroupFigures[] = [...sizes.keys()]
    .filter((g): g is string => g !== null)
    .sort((a, b) => a.localeCompare(b))
    .map((name) => {
      if (!shown.has(name)) return { name, shown: false };
      const leaveOut = shown.get(name)!;
      const set = responses
        .filter((r) => r.groupTag === name)
        .map((r) => ({ ...r, answers: r.answers.filter((a) => !leaveOut.has(a.itemId)) }));
      return { name, shown: true, scores: scoreSet(set) };
    });

  return { scores: scoreSet(responses), groups, shown };
}

/** One 360 rater: the set they fall in, whether they are the manager, and their answers. */
export type Rater<K extends string> = { set: K; manager: boolean; answers: ScoringAnswer[] };

/**
 * Figures for a 360: all raters, and each set that may show. A statement only
 * the manager rated is left out of all raters, and the same per-statement rule
 * runs within the sets. The caller has already checked passesFloor.
 */
export function discloseRaters<K extends string>(input: {
  competencies: ScoringCompetency[];
  items: ScoringItem[];
  raters: Rater<K>[];
  /** Every set a rater can fall in, in display order. */
  keys: K[];
  /** A set that shows only beside another shown set. */
  notAlone: K;
}): { all: Scores; groups: { key: K; scores: Scores }[] } {
  const { competencies, items, raters, keys, notAlone } = input;
  const shown = setsToShow(
    keys.map((key) => {
      const set = raters.filter((r) => r.set === key);
      return { key, n: set.length, managers: set.filter((r) => r.manager).length };
    }),
    undefined,
    notAlone,
  );

  // Per statement, the same rule on the ratings themselves: people choosing
  // "Don't know" can leave a set with few ratings, or only the manager's.
  const isRated = (a: ScoringAnswer) => !a.dontKnow && isRating(a.rating);
  const ratingIds = items.filter((i) => i.type === "rating").map((i) => i.id);
  const keepFor = new Map<string, Set<K>>();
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
        notAlone,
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
  return {
    all: scoreSet(raters, (itemId) => !allOnlyManager.has(itemId)),
    groups: keys
      .filter((key) => shown.has(key))
      .map((key) => ({
        key,
        scores: scoreSet(
          raters.filter((r) => r.set === key),
          (itemId) => keepFor.get(itemId)?.has(key) ?? true,
        ),
      })),
  };
}
