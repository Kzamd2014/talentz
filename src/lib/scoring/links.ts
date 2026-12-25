/**
 * Which themes move together: across everyone who answered, whether people
 * who scored one section higher also tended to score another higher. Plain
 * correlation, worked out from each person's average per section. It never
 * says one thing causes another.
 *
 * A link is named only when the number of people makes it reasonably sure (the
 * low end of the usual 95% range is above zero) AND it would still be named
 * with any 4 people left out.
 *
 * The page also shows how many people chose each rating, so a word could tell
 * how someone who answered one statement unlike the rest answered another.
 * So every statement's answers are first put in bands of at least 5 people
 * (inBands), and everything below reads only the band: nobody's answer can be
 * told from those of at least 4 others. What leaves this file is a word per pair, never the figure or an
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

/**
 * One statement's answers, by person, with each replaced by the average of
 * its band: neighbouring ratings put together until at least 5 people share
 * the band. The bands come only from how many people chose each rating. Up to
 * 4 people with no rating join the largest band, as leaving them out would
 * show; 5 or more stay out together, as null.
 */
export function inBands(ratings: (number | null)[]): (number | null)[] {
  const bands: { upTo: number; people: number; sum: number }[] = [];
  let open = { upTo: 0, people: 0, sum: 0 };
  for (const value of [...new Set(ratings)].filter((x) => x !== null).sort((x, y) => x - y)) {
    const people = ratings.filter((x) => x === value).length;
    open = { upTo: value, people: open.people + people, sum: open.sum + value * people };
    if (passesFloor(open.people)) {
      bands.push(open);
      open = { upTo: 0, people: 0, sum: 0 };
    }
  }
  if (open.people) {
    const last = bands.pop() ?? { people: 0, sum: 0 };
    bands.push({ upTo: open.upTo, people: last.people + open.people, sum: last.sum + open.sum });
  }
  const average = (band: { people: number; sum: number }) => band.sum / band.people;
  const skipped = ratings.filter((x) => x === null).length;
  const largest = bands.length && !passesFloor(skipped) ? average(bands.reduce((x, y) => (y.people > x.people ? y : x))) : null;
  return ratings.map((x) => (x === null ? largest : average(bands.find((band) => x <= band.upTo)!)));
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
 * the survey's order. A person counts for a section only when they have at
 * least half of its statements. `items` are the rating statements whose own
 * scores may be shown. Reads answers only through inBands.
 */
export function themeLinks(sections: { id: string }[], items: { id: string; competencyId: string | null }[], people: { answers: ScoringAnswer[] }[]): ThemeLinks {
  const given = people.map((p) => new Map(p.answers.flatMap((x) => (!x.dontKnow && isRating(x.rating) ? [[x.itemId, x.rating] as const] : []))));
  const averages = new Map(
    sections.map(({ id }) => {
      const statements = items.filter((i) => i.competencyId === id).map((i) => inBands(given.map((g) => g.get(i.id) ?? null)));
      return [
        id,
        people.map((_, who) => {
          const mine = statements.flatMap((banded) => banded[who] ?? []);
          return mine.length && mine.length * 2 >= statements.length ? mine.reduce((x, y) => x + y, 0) / mine.length : null;
        }),
      ] as const;
    }),
  );
  const links: ThemeLink[] = [];
  const counts: Record<string, number> = {};
  sections.forEach(({ id: a }, n) => {
    for (const { id: b } of sections.slice(n + 1)) {
      const second = averages.get(b)!;
      const pairs = averages.get(a)!.flatMap((x, who): [number, number][] => (x === null || second[who] === null ? [] : [[x, second[who]]]));
      counts[pairKey(a, b)] = pairs.length;
      if (enoughForLinks(pairs.length)) links.push({ a, b, level: linkLevel(pairs) });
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
