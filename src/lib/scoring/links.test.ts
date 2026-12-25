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

  it("needs 30 people who rated both sections, and leaves people out only 5 at a time", () => {
    const skip = (count: number, item: string) => people(34).map((p, n) => ({ answers: p.answers.map((a) => (n < count && a.itemId.startsWith(item) ? rate(a.itemId, null) : a)) }));
    expect(levels(themeLinks(sections, items, skip(5, "g")))).toEqual(["ew opposite"]);
    expect(themeLinks(sections, items, skip(4, "g")).links).toHaveLength(3);
    // One of two statements is half.
    expect(themeLinks(sections, items, skip(5, "g1")).links).toHaveLength(3);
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

  it("puts every answer in a band with at least 4 others, wherever it sits", () => {
    const random = seededRandom(3);
    for (let round = 0; round < 300; round++) {
      const lean = random() * 5;
      const bands = inBands(Array.from({ length: 30 }, () => (random() < 0.1 ? null : Math.min(5, 1 + Math.floor(random() * random() * 3 + lean)))));
      for (const x of new Set(bands)) expect(bands.filter((y) => y === x).length).toBeGreaterThanOrEqual(5);
    }
    expect(inBands([1, 1, 1, 1, 1, 3, 5, 5, 5, 5, 5, null])).toEqual([1, 1, 1, 1, 1, ...Array(7).fill(28 / 6)]);
  });

  it("reads the same when two people in a band trade answers to one statement", () => {
    const random = seededRandom(11);
    const ids = items.map((i) => i.id);
    const seen = new Set<string>();
    for (let round = 0; round < 150; round++) {
      const total = 30 + Math.floor(random() * 6);
      const table = Array.from({ length: total }, () => {
        const mood = random() < 0.25 ? 1 : 5;
        return new Map<string, number | null>(ids.map((id) => [id, random() < 0.03 ? null : random() < 0.1 ? 1 + Math.floor(random() * 5) : mood]));
      });
      const read = () => themeLinks(sections, items, table.map((row) => ({ answers: ids.map((id) => rate(id, row.get(id)!)) })));
      const before = read();
      for (const l of before.links) seen.add(l.level);
      for (const id of ids) {
        const bands = inBands(table.map((row) => row.get(id)!));
        // The person whose answer is rarest trades with everyone who shares their band.
        const count = (x: number | null) => table.filter((row) => row.get(id) === x).length;
        const odd = table.map((_, n) => n).sort((x, y) => count(table[x].get(id)!) - count(table[y].get(id)!))[0];
        for (const [other, band] of bands.entries()) {
          if (band !== bands[odd]) continue;
          const [x, y] = [table[odd].get(id)!, table[other].get(id)!];
          if (x === y) continue;
          table[odd].set(id, y);
          table[other].set(id, x);
          expect(read()).toEqual(before);
          table[odd].set(id, x);
          table[other].set(id, y);
        }
      }
    }
    expect([...seen]).toEqual(expect.arrayContaining(["close", "some", "unclear"]));
    // Thousands of trades: 2.5 seconds here, over 5 on a busy GitHub machine.
  }, 30_000);

  it("closes the cases the privacy review found", () => {
    const table = (rows: { e1: number | null; e2: number | null; g: number }[]) => themeLinks(sections, items, rows.map((r) => ({ answers: [rate("e1", r.e1), rate("e2", r.e2), rate("g1", r.g), rate("g2", r.g)] })));
    // One person said "Don't know": their other answer must not show.
    const skipper = (theirs: number) => table(Array.from({ length: 31 }, (_, n) => {
      const g = n === 0 ? theirs : n === 7 ? 6 - theirs : n < 7 ? 1 : 5;
      const e = n === 0 ? null : n < 6 ? 1 : 5;
      return { e1: e, e2: e, g };
    }));
    expect(skipper(1)).toEqual(skipper(5));
    // One person gave the first statement a 1: their answer to the second must not show.
    const second = (theirs: number) => table(Array.from({ length: 31 }, (_, n) => ({ e1: n === 0 ? 1 : 5, e2: n === 0 ? theirs : n === 6 ? 6 - theirs : n < 6 ? 1 : 5, g: n >= 1 && n < 6 ? 1 : 5 })));
    expect(second(1)).toEqual(second(5));
    // Whether one person skipped both statements or two skipped one each.
    const skips = (other: number) => table(Array.from({ length: 30 }, (_, n) => ({ e1: n === 0 ? null : 1 + (n % 5), e2: n === other ? null : 1 + (n % 5), g: 1 + (n % 5) })));
    expect(skips(0).links.map((l) => l.a + l.b)).toEqual(skips(5).links.map((l) => l.a + l.b));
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
