/**
 * Scoring: plain, deterministic math with no database or AI. Everything that
 * turns answers into numbers lives here so it can be tested on its own.
 *
 * - Ratings are 1-5. "Don't know" is counted separately and left out of scores.
 * - An item's score is the mean of its ratings.
 * - A competency's score is the mean of its items' scores, so each statement
 *   counts equally however many people answered it.
 * - Gap = target minus score (positive means below target).
 * - Means and gaps are rounded to 2 decimal places.
 * - Item floor: with `minRated` set, a statement with fewer ratings than that
 *   shows no score or spread and is left out of every competency and overall
 *   mean. Otherwise one person's rating could show as the score (for example
 *   when everyone else chose "Don't know").
 */

/** Results built from fewer responses than this are never shown. */
export const ANONYMITY_FLOOR = 5;

export type ScoringItem = { id: string; competencyId: string | null; type: "rating" | "comment" };
export type ScoringCompetency = { id: string; name: string; targetLevel: number | null };
export type ScoringAnswer = { itemId: string; rating: number | null; dontKnow: boolean; comment: string | null };
export type ScoringResponse = { groupTag: string | null; answers: ScoringAnswer[] };

/** Counts of each rating, index 0 = rating 1 ... index 4 = rating 5. */
export type Distribution = [number, number, number, number, number];

export type ItemScore = {
  itemId: string;
  /** Number of 1-5 ratings (excludes "Don't know"). */
  rated: number;
  dontKnow: number;
  mean: number | null;
  distribution: Distribution;
  /** True when fewer than `minRated` ratings: mean is null and distribution is empty. */
  suppressed: boolean;
};

export type CompetencyScore = {
  competencyId: string;
  name: string;
  target: number | null;
  mean: number | null;
  gap: number | null;
  rated: number;
  dontKnow: number;
  distribution: Distribution;
  items: ItemScore[];
};

export type Scores = {
  responses: number;
  overall: { mean: number | null; rated: number; dontKnow: number; distribution: Distribution };
  competencies: CompetencyScore[];
};

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const emptyDistribution = (): Distribution => [0, 0, 0, 0, 0];

export const isRating = (r: number | null): r is number => r !== null && Number.isInteger(r) && r >= 1 && r <= 5;

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return round2(values.reduce((a, b) => a + b, 0) / values.length);
}

function addDistributions(list: Distribution[]): Distribution {
  const total = emptyDistribution();
  for (const d of list) d.forEach((n, i) => (total[i] += n));
  return total;
}

export function scoreItem(itemId: string, answers: ScoringAnswer[], minRated = 0): ItemScore {
  const distribution = emptyDistribution();
  const ratings: number[] = [];
  let dontKnow = 0;
  for (const a of answers) {
    if (a.itemId !== itemId) continue;
    if (a.dontKnow) dontKnow++;
    else if (isRating(a.rating)) {
      ratings.push(a.rating);
      distribution[a.rating - 1]++;
    }
  }
  if (ratings.length < minRated) {
    return { itemId, rated: ratings.length, dontKnow, mean: null, distribution: emptyDistribution(), suppressed: true };
  }
  return { itemId, rated: ratings.length, dontKnow, mean: mean(ratings), distribution, suppressed: false };
}

/** Gap = target minus score. Null when either is missing. */
export function gap(target: number | null, score: number | null): number | null {
  if (target === null || score === null) return null;
  return round2(target - score);
}

/**
 * Score a set of responses. Callers must apply the response-level anonymity
 * floor first, and pass `minRated: ANONYMITY_FLOOR` for anything shown.
 */
export function score(
  competencies: ScoringCompetency[],
  items: ScoringItem[],
  responses: ScoringResponse[],
  minRated = 0,
): Scores {
  const answers = responses.flatMap((r) => r.answers);
  const ratingItems = items.filter((i) => i.type === "rating");
  const itemScores = new Map(ratingItems.map((i) => [i.id, scoreItem(i.id, answers, minRated)]));

  const comps: CompetencyScore[] = competencies.map((c) => {
    const scored = ratingItems.filter((i) => i.competencyId === c.id).map((i) => itemScores.get(i.id)!);
    const itemMeans = scored.map((s) => s.mean).filter((m): m is number => m !== null);
    const compMean = mean(itemMeans);
    return {
      competencyId: c.id,
      name: c.name,
      target: c.targetLevel,
      mean: compMean,
      gap: gap(c.targetLevel, compMean),
      rated: scored.reduce((n, s) => n + (s.suppressed ? 0 : s.rated), 0),
      dontKnow: scored.reduce((n, s) => n + s.dontKnow, 0),
      distribution: addDistributions(scored.map((s) => s.distribution)),
      items: scored,
    };
  });

  const all = [...itemScores.values()];
  const overallMeans = all.map((s) => s.mean).filter((m): m is number => m !== null);
  return {
    responses: responses.length,
    overall: {
      mean: mean(overallMeans),
      rated: all.reduce((n, s) => n + (s.suppressed ? 0 : s.rated), 0),
      dontKnow: all.reduce((n, s) => n + s.dontKnow, 0),
      distribution: addDistributions(all.map((s) => s.distribution)),
    },
    competencies: comps,
  };
}

/** Competencies with a gap, largest gap first (ties by name). */
export function byLargestGap(competencies: CompetencyScore[]): CompetencyScore[] {
  return competencies
    .filter((c) => c.gap !== null)
    .sort((a, b) => b.gap! - a.gap! || a.name.localeCompare(b.name));
}

/**
 * Which group breakdowns can be shown. A group is shown only with at least
 * ANONYMITY_FLOOR responses. Also, the responses left out of shown groups
 * (small groups plus untagged responses) must be none or at least the floor
 * too; otherwise they could be worked out by subtracting the shown groups
 * from the overall result. If needed, the smallest shown groups are withheld
 * until that holds.
 */
export function groupsToShow(groupSizes: Map<string | null, number>): Set<string> {
  const total = [...groupSizes.values()].reduce((a, b) => a + b, 0);
  const shown = [...groupSizes.entries()]
    .filter((e): e is [string, number] => e[0] !== null && e[1] >= ANONYMITY_FLOOR)
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  let leftOver = total - shown.reduce((n, [, size]) => n + size, 0);
  while (leftOver > 0 && leftOver < ANONYMITY_FLOOR && shown.length > 0) {
    leftOver += shown.shift()![1];
  }
  // A single shown group covering everyone repeats the overall result; that's fine.
  return new Set(shown.map(([name]) => name));
}

/** How many responses a set of figures was built from: in total, and per group shown. */
export type FigureCounts = { total: number; groups: Map<string, number> };

/**
 * Whether new figures may replace ones someone has already seen. The total,
 * each group shown both times, and everyone outside those groups must each
 * have moved by 0 or by at least ANONYMITY_FLOOR. Otherwise comparing the two,
 * or subtracting one part from another, could single out a few people.
 */
export function safeToUpdate(before: FigureCounts, after: FigureCounts): boolean {
  const safe = (moved: number) => moved === 0 || Math.abs(moved) >= ANONYMITY_FLOOR;
  let restBefore = before.total;
  let restAfter = after.total;
  for (const [name, now] of after.groups) {
    const then = before.groups.get(name);
    if (then === undefined) continue;
    if (!safe(now - then)) return false;
    restBefore -= then;
    restAfter -= now;
  }
  return safe(after.total - before.total) && safe(restAfter - restBefore);
}

/**
 * Which statements to leave out of each shown group's figures. Groups that
 * pass the floor overall can still have few ratings on one statement (others
 * chose "Don't know" or skipped it), and a group's section average can stand
 * in for a statement's score. So, per statement, the same rule as
 * groupsToShow: a group counts only with at least ANONYMITY_FLOOR ratings, and
 * the ratings left out of counted groups must be none or at least the floor,
 * or they could be worked out from the everyone figure; if needed the smallest
 * counted groups are left out until that holds. Returns, per group, the
 * statement ids to leave out.
 */
export function statementsToWithhold(
  itemIds: string[],
  totalRated: Map<string, number>,
  groupRated: Map<string, Map<string, number>>,
): Map<string, Set<string>> {
  const withheld = new Map([...groupRated.keys()].map((g) => [g, new Set<string>()]));
  for (const itemId of itemIds) {
    const counted = [...groupRated.entries()]
      .map(([g, rated]) => [g, rated.get(itemId) ?? 0] as const)
      .filter(([, n]) => n >= ANONYMITY_FLOOR)
      .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
    let leftOver = (totalRated.get(itemId) ?? 0) - counted.reduce((n, [, size]) => n + size, 0);
    while (leftOver > 0 && leftOver < ANONYMITY_FLOOR && counted.length > 0) {
      leftOver += counted.shift()![1];
    }
    const keep = new Set(counted.map(([g]) => g));
    for (const [g, set] of withheld) if (!keep.has(g)) set.add(itemId);
  }
  return withheld;
}

export type ChangeRow = { name: string; before: number | null; after: number | null; change: number | null };

/**
 * Change between two rounds, per competency or theme matched by name (in the
 * later round's order), plus overall. Change = later minus earlier.
 */
export function compareScores(before: Scores, after: Scores): { overall: ChangeRow; rows: ChangeRow[] } {
  const diff = (a: number | null, b: number | null) => (a === null || b === null ? null : round2(b - a));
  const earlier = new Map(before.competencies.map((c) => [c.name, c.mean]));
  const rows = after.competencies
    .filter((c) => c.items.length > 0)
    .map((c) => {
      const prev = earlier.get(c.name) ?? null;
      return { name: c.name, before: prev, after: c.mean, change: diff(prev, c.mean) };
    });
  return {
    overall: { name: "Overall", before: before.overall.mean, after: after.overall.mean, change: diff(before.overall.mean, after.overall.mean) },
    rows,
  };
}
