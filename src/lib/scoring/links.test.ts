import { describe, expect, it } from "vitest";
import { linksSummary, linksView } from "@/lib/report/links";
import { seededRandom } from "@/db/sample-org";
import { safeShift } from "@/lib/privacy/floor";
import { holdsWithout, inBands, pairKey, settleLinks, type ThemeLink, themeLinks } from "./links";
import type { CompetencyScore } from "./score";

const sections = [{ id: "e" }, { id: "g" }, { id: "w" }];
const items = ["e1", "e2", "g1", "g2", "w1", "w2"].map((id) => ({ id, competencyId: id[0] }));
const rate = (itemId: string, rating: number | null) => ({ itemId, rating, dontKnow: rating === null, comment: null });
/** Growth follows engagement, workload runs the other way. */
const people = (n: number) =>
  Array.from({ length: n }, (_, k) => {
    const mood = (k % 5) + 1;
    return { answers: [rate("e1", mood), rate("e2", mood), rate("g1", mood), rate("g2", Math.min(5, mood + 1)), rate("w1", 6 - mood), rate("w2", 6 - mood)] };
  });

/** The correlation, the textbook way. */
function correlation(pairs: [number, number][]) {
  const mean = (k: 0 | 1) => pairs.reduce((sum, p) => sum + p[k], 0) / pairs.length;
  const [mx, my] = [mean(0), mean(1)];
  const sum = (f: (x: number, y: number) => number) => pairs.reduce((s, [x, y]) => s + f(x - mx, y - my), 0);
  return sum((x, y) => x * y) / Math.sqrt(sum((x) => x * x) * sum((_, y) => y * y));
}
/** Every way to leave out up to `k` of the list. */
function* without<T>(list: T[], k: number, from = 0): Generator<T[]> {
  yield list;
  if (k) for (let i = from; i < list.length; i++) yield* without(list.toSpliced(i, 1), k - 1, i);
}
const levels = (r: { links: ThemeLink[] }) => r.links.map((l) => `${l.a}${l.b} ${l.level}`);

describe("which themes move together", () => {
  it("never says a link holds with people left out when it doesn't", () => {
    const random = seededRandom(7);
    let held = 0;
    for (let round = 0; round < 60; round++) {
      const pairs = Array.from({ length: 12 }, (): [number, number] => {
        const x = random() * 4;
        return [x, x + random() * 0.9];
      });
      if (!holdsWithout(pairs, 0.6, 2)) continue;
      held++;
      for (const kept of without(pairs, 2)) expect(correlation(kept)).toBeGreaterThanOrEqual(0.6);
    }
    expect(held).toBeGreaterThan(10);
  });

  it("says nothing for 29 people, and gives pairs a word for 30", () => {
    expect(themeLinks(sections, items, people(29)).links).toEqual([]);
    const { links, counts } = themeLinks(sections, items, people(30));
    expect(links).toEqual([
      { a: "e", b: "g", level: "close" },
      { a: "e", b: "w", level: "opposite" },
      { a: "g", b: "w", level: "opposite" },
    ]);
    expect(counts[pairKey("e", "g")]).toBe(30);
  });

  it("needs 30 people who rated both sections, each at least half answered", () => {
    const some = people(30);
    some[0].answers = some[0].answers.map((a) => (a.itemId[0] === "g" ? rate(a.itemId, null) : a));
    expect(levels(themeLinks(sections, items, some))).toEqual(["ew opposite"]);
    // One of two statements is half.
    some[0].answers = people(1)[0].answers.map((a) => (a.itemId === "g1" ? rate("g1", null) : a));
    expect(themeLinks(sections, items, some).links).toHaveLength(3);
  });

  it("gives nothing away about up to 4 people who answered unlike the rest", () => {
    // Everyone else gives Engagement 5 and the same spread elsewhere; `odd`
    // people give it 1. Which of the others' answers are theirs must not show.
    const said = (odd: number[]) =>
      themeLinks(sections, items, Array.from({ length: 40 }, (_, n) => {
        const [g, w] = [n < 5 ? 1 : 5, 1 + (n % 5)];
        return { answers: ["e1", "e2"].map((i) => rate(i, odd.includes(n) ? 1 : 5)).concat(rate("g1", g), rate("g2", g), rate("w1", w), rate("w2", w)) };
      })).links;
    for (const who of [[0], [39], [0, 1], [0, 1, 2, 3], [10, 20, 30, 35], [0, 1, 38, 39]]) expect(said(who)).toEqual(said([20]));
    // Five people are enough to speak of.
    expect(said([0, 1, 2, 3, 4])[0]).toMatchObject({ a: "e", b: "g", level: "close" });
  });

  /** People by their answers to e and g, one rating for both statements of each. */
  const word = (rows: [number, number][]) => themeLinks(sections, items, rows.map(([e, g]) => ({ answers: [rate("e1", e), rate("e2", e), rate("g1", g), rate("g2", g)] }))).links[0]?.level;

  it("gives the same word whether or not the odd ones out are the same people", () => {
    for (const total of [30, 40, 60]) {
      for (const [low, mid, high] of [[1, 4, 5], [2, 4, 5], [1, 3, 5], [1, 2, 5]]) {
        for (const odd of [1, 2, 3, 4]) {
          const half = Math.floor((total - odd) / 2);
          const base = Array.from({ length: total }, (_, n) => (n < odd ? low : n < odd + half ? mid : high));
          const together = word(base.map((x) => [x, x]));
          // The odd people in one section trade answers in the other with people who gave the middle answer.
          const apart = base.map((x, n): [number, number] => [x, n < odd ? mid : n < odd * 2 ? low : x]);
          expect(word(apart)).toBe(together);
        }
      }
    }
  });

  it("puts a rare answer in a band with at least 4 others, wherever it sits", () => {
    const values = [...Array(6).fill(1), 3, ...Array(20).fill(5), 5.5];
    const bands = [...inBands(new Map(values.map((x, n) => [n, x]))).values()];
    for (const x of new Set(bands)) expect(bands.filter((y) => y === x).length).toBeGreaterThanOrEqual(5);
    expect(new Set(bands).size).toBe(2);
  });

  it("lists a pair the same whether the people who skipped each section are the same or not", () => {
    const skip = (e: number, g: number) =>
      themeLinks(sections, items, people(31).map((p, n) => ({ answers: p.answers.map((a) => ((n === e && a.itemId[0] === "e") || (n === g && a.itemId[0] === "g") ? rate(a.itemId, null) : a)) }))).links.map((l) => l.a + l.b);
    expect(skip(3, 3)).toEqual(skip(3, 4));
  });

  it("moves a pair on only when nobody or at least 5 people were added to it", () => {
    const link = (level: ThemeLink["level"]) => [{ a: "e", b: "g", level }];
    const settle = (from: number, to: number, before = link("close")) => settleLinks({ links: before, counts: { "link:e|g": from } }, { links: link("some"), counts: { "link:e|g": to } }, safeShift);
    expect(settle(35, 36)).toEqual({ links: link("close"), counts: { "link:e|g": 35 } });
    expect(settle(35, 40)).toEqual({ links: link("some"), counts: { "link:e|g": 40 } });
    // Not shown at 29, so not at 30 either.
    expect(settle(29, 30, []).links).toEqual([]);
    expect(settleLinks({ links: [], counts: {} }, { links: link("some"), counts: { "link:e|g": 31 } }, safeShift).links).toEqual(link("some"));
  });
});

describe("what the results say about it", () => {
  const section = (competencyId: string, name: string, mean: number, target: number | null) => ({ competencyId, name, mean, target, gap: target === null ? null : target - mean }) as CompetencyScore;
  const list = [section("w", "Workload", 2.8, 3.5), section("e", "Engagement", 3.5, 4), section("g", "Growth", 3, 3.5), section("b", "Belonging", 4.2, 4)];
  const links: ThemeLink[] = [
    { a: "w", b: "g", level: "close" },
    { a: "e", b: "b", level: "close" },
    { a: "e", b: "g", level: "some" },
    { a: "w", b: "e", level: "unclear" },
  ];

  it("compares with Engagement, largest gap first within a word, unless another section is chosen", () => {
    const view = linksView(links, list)!;
    expect(view.outcome.name).toBe("Engagement");
    expect(view.rows.map((r) => [r.name, r.level, r.start])).toEqual([["Belonging", "close", false], ["Growth", "some", true], ["Workload", "unclear", false]]);
    expect(linksView(links, list, "w")!.outcome.name).toBe("Workload");
    expect(linksView(links, list, "nope")!.outcome.name).toBe("Engagement");
    expect(linksView([], list)).toBeNull();
  });

  it("never words a link as a cause", () => {
    const said = linksSummary(linksView(links, list)!);
    expect(said).toBe("People who scored Growth higher also tended to score Engagement higher, and it is below target. That makes it a good place to start the conversation.");
    expect(linksSummary(linksView([links[3]], list)!)).toBe("None of the others clearly moved up with Engagement in this survey.");
    expect(said).not.toMatch(/driv|caus|impact|because|improve/i);
  });
});
