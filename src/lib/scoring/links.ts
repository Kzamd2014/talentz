/**
 * Which themes move together: across everyone who answered, whether people
 * who scored one section higher also tended to score another higher. Plain
 * correlation, worked out from each person's average per section. It never
 * says one thing causes another.
 *
 * A link is named only when the number of people makes it reasonably sure (the
 * low end of the usual 95% range is above zero) AND it would still be named
 * with any 4 people left out. Before that, people are put in bands of at least
 * 5 per section and only the band counts. Without these, one person who
 * answered unlike the rest could decide the word, by agreeing or by not, and
 * it would say how they answered elsewhere. What leaves this file is a word per pair, never the figure or an
 * order within a word, which would give the same thing away.
 */
import { enoughForLinks, passesFloor, PEOPLE_A_LINK_SURVIVES } from "@/lib/privacy/floor";
import { isRating, type ScoringAnswer } from "./score";

export type LinkLevel = "close" | "some" | "unclear" | "opposite";
export type ThemeLink = { a: string; b: string; level: LinkLevel };
/** `counts` is how many people rated both sections of each pair, by pairKey: server-only. */
export type ThemeLinks = { links: ThemeLink[]; counts: Record<string, number> };

export const pairKey = (a: string, b: string) => `link:${a}|${b}`;

const CLOSE = 0.6;
const SOME = 0.3;
const ORDER: LinkLevel[] = ["close", "some", "opposite", "unclear"];

/** The smallest correlation that is reasonably sure to be above zero with n people. */
const sureFrom = (n: number) => Math.tanh(1.96 / Math.sqrt(n - 3));

/**
 * Whether the correlation is at least `t`, and stays so whichever `leaveOut`
 * people are left out. It may say no when the answer is yes, never the
 * reverse.
 *
 * Why it holds: put both sections on one scale, u and v, each with squares
 * summing to 1. By the inequality of means, a correlation is at least t when
 * the sum of q = uv - t(u² + v²)/2 over the people kept, less a correction for
 * their new averages, is above 0. The sum over everyone is r - t. Leaving
 * people out takes away at most the largest q values and that correction,
 * which is at most (1 - t)(U² + V²) / 2(n - leaveOut), with U and V the
 * largest sums of u and v that many people can have.
 */
export function holdsWithout(pairs: [number, number][], t: number, leaveOut: number): boolean {
  const n = pairs.length;
  if (n <= leaveOut) return false;
  const scaled = (k: 0 | 1) => {
    const mean = pairs.reduce((sum, p) => sum + p[k], 0) / n;
    const size = Math.sqrt(pairs.reduce((sum, p) => sum + (p[k] - mean) ** 2, 0));
    // Everyone gave the same score: nothing moves, so there is nothing to compare.
    return size < 1e-9 ? null : pairs.map((p) => (p[k] - mean) / size);
  };
  const [u, v] = [scaled(0), scaled(1)];
  if (!u || !v) return false;
  const largest = (values: number[]) => values.filter((x) => x > 0).sort((x, y) => y - x).slice(0, leaveOut).reduce((x, y) => x + y, 0);
  const reach = (values: number[]) => Math.max(largest(values), largest(values.map((x) => -x)));
  const q = u.map((x, i) => x * v[i] - (t * (x * x + v[i] * v[i])) / 2);
  const correction = ((1 - t) * (reach(u) ** 2 + reach(v) ** 2)) / (2 * (n - leaveOut));
  return q.reduce((x, y) => x + y, 0) - largest(q) - correction > 1e-9;
}

/** Each person's average replaced by the average of their band: neighbouring averages put together until at least 5 people share the band. */
export function inBands(averages: Map<number, number>): Map<number, number> {
  const bands: [number, number][][] = [];
  let open: [number, number][] = [];
  const sorted = [...averages].sort((x, y) => x[1] - y[1]);
  sorted.forEach((person, n) => {
    open.push(person);
    // People with the same average always share a band.
    const ends = n === sorted.length - 1 || sorted[n + 1][1] - person[1] > 1e-9;
    if (ends && passesFloor(open.length)) {
      bands.push(open);
      open = [];
    }
  });
  if (open.length) bands.push([...(bands.pop() ?? []), ...open]);
  return new Map(bands.flatMap((band) => {
    const middle = band.reduce((sum, [, x]) => sum + x, 0) / band.length;
    return band.map(([who]) => [who, middle] as const);
  }));
}

export function linkLevel(pairs: [number, number][]): LinkLevel {
  if (!enoughForLinks(pairs.length)) return "unclear";
  const sure = sureFrom(pairs.length - PEOPLE_A_LINK_SURVIVES);
  const atLeast = (t: number, list = pairs) => holdsWithout(list, Math.max(t, sure), PEOPLE_A_LINK_SURVIVES);
  if (atLeast(CLOSE)) return "close";
  if (atLeast(SOME)) return "some";
  return atLeast(SOME, pairs.map(([x, y]) => [x, -y])) ? "opposite" : "unclear";
}

/**
 * Every pair of sections that enough people rated both of, by word and then in
 * the survey's order. A person counts for a section only when they rated at
 * least half of its statements. `items` are the rating statements whose own
 * scores may be shown.
 */
export function themeLinks(sections: { id: string }[], items: { id: string; competencyId: string | null }[], people: { answers: ScoringAnswer[] }[]): ThemeLinks {
  const statements = new Map(sections.map((s) => [s.id, items.filter((i) => i.competencyId === s.id).map((i) => i.id)]));
  const ratings = people.map((p) => new Map(p.answers.flatMap((x) => (!x.dontKnow && isRating(x.rating) ? [[x.itemId, x.rating] as const] : []))));
  const averages = new Map(
    sections.map(({ id }) => {
      const ids = statements.get(id)!;
      const mine = new Map<number, number>();
      ratings.forEach((rated, who) => {
        const given = ids.flatMap((i) => rated.get(i) ?? []);
        if (given.length && given.length * 2 >= ids.length) mine.set(who, given.reduce((x, y) => x + y, 0) / given.length);
      });
      return [id, inBands(mine)] as const;
    }),
  );
  const links: ThemeLink[] = [];
  const counts: Record<string, number> = {};
  sections.forEach(({ id: a }, n) => {
    for (const { id: b } of sections.slice(n + 1)) {
      const [first, second] = [averages.get(a)!, averages.get(b)!];
      const pairs = [...first].flatMap(([who, x]): [number, number][] => (second.has(who) ? [[x, second.get(who)!]] : []));
      counts[pairKey(a, b)] = pairs.length;
      // The fewest people who can have rated both. The true number would show whether the ones who skipped each section are the same people.
      if (enoughForLinks(first.size + second.size - people.length)) links.push({ a, b, level: linkLevel(pairs) });
    }
  });
  return { links: byWord(links), counts };
}

/** Closest word first; within a word, the order they came in. */
export const byWord = (links: ThemeLink[]) => [...links].sort((x, y) => ORDER.indexOf(x.level) - ORDER.indexOf(y.level));

/**
 * What to show after earlier results: a pair moves on only when the people
 * behind it moved by 0 or at least the floor. Otherwise it stays as shown,
 * present or not, so one more person rating both can't be read from it.
 */
export function settleLinks(before: { links: ThemeLink[]; counts: Record<string, number> }, after: ThemeLinks, safeShift: (moved: number) => boolean): ThemeLinks {
  const held = (key: string) => before.counts[key] !== undefined && !safeShift((after.counts[key] ?? 0) - before.counts[key]);
  const key = (l: ThemeLink) => pairKey(l.a, l.b);
  return {
    links: byWord([...after.links.filter((l) => !held(key(l))), ...before.links.filter((l) => held(key(l)))]),
    counts: Object.fromEntries(Object.entries(after.counts).map(([k, n]) => [k, held(k) ? before.counts[k] : n])),
  };
}
