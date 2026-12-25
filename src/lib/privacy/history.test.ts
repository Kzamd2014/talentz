import { describe, expect, it } from "vitest";
import { groupsToShow } from "./floor";
import { type Cells, holdBackNew, keepSafe, type Reading, readingOf, safeBeside, safeTogether } from "./history";

/** Repeatable pseudo-random numbers, so a failure can be run again. */
function numbers(seed: number) {
  let s = seed;
  return (below: number) => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return Math.floor((s / 2 ** 32) * below);
  };
}

/**
 * The rule worked out the slow way: every way to add and subtract the figures
 * shown, one of each at most, and the fewest people any answer is about.
 */
function smallestDifference(readings: Cells[]): number {
  const groups = [...new Set(readings.flatMap((r) => r.added.map(([g]) => g)))];
  const cell = (i: number, g: string | null) => i * groups.length + groups.indexOf(g);
  const people = new Array(readings.length * groups.length).fill(0);
  readings.forEach((r, i) => r.added.forEach(([g, n]) => (people[cell(i, g)] = n)));
  const figures: number[][] = [];
  readings.forEach((r, i) => {
    const upTo = (only?: string) => people.map((_, c) => (Math.floor(c / groups.length) <= i && (only === undefined || groups[c % groups.length] === only) ? 1 : 0));
    if (!r.hidden) figures.push(upTo(), ...r.shown.map((g) => upTo(g)));
  });
  let least = Infinity;
  const walk = (k: number, sum: number[]) => {
    if (k === figures.length) {
      const n = sum.reduce((t, times, c) => t + Math.abs(times) * people[c], 0);
      if (n > 0) least = Math.min(least, n);
      return;
    }
    for (const times of [-1, 0, 1]) walk(k + 1, times ? sum.map((v, c) => v + times * figures[k][c]) : sum);
  };
  walk(0, people.map(() => 0));
  return least;
}

const reading = (added: Cells["added"], ...shown: string[]): Cells => ({ added, shown });

describe("safeTogether", () => {
  it("rejects a group shown for the first time when the earlier left-over minus it is 1 to 4 people", () => {
    const first = reading([["A", 10], ["B", 5], ["C", 2]], "A");
    expect(safeTogether([first, reading([["C", 5]], "A", "B", "C")])).toBe(false);
    expect(safeTogether([first, reading([["C", 5]], "A")])).toBe(true);
    expect(safeTogether([first, reading([["B", 3], ["C", 5]], "A", "B", "C")])).toBe(true);
  });

  it("rejects two people swapped between figures of the same size", () => {
    const first = reading([["B", 4], ["C", 1]]);
    expect(safeTogether([first, reading([["B", 1], ["C", 4]], "B", "C")])).toBe(false);
  });

  it("finds what only three readings together give away", () => {
    // Reading 2 minus reading 1 is 5 B and 2 C; B then shows for the first time.
    const readings = [reading([["A", 5]]), reading([["B", 5], ["C", 2]]), reading([["C", 5]], "B")];
    expect(safeTogether(readings)).toBe(false);
  });

  it("counts people in a total that wasn't shown from the next one that was", () => {
    expect(safeTogether([{ added: [["A", 3]], shown: [], hidden: true }, reading([["A", 2]], "A")])).toBe(true);
    expect(safeTogether([reading([["A", 5]]), reading([["A", 2]])])).toBe(false);
  });

  it("checks combined figures for several groups", () => {
    const readings = [reading([["A", 10], ["E", 3], ["W", 2], ["C", 2]], "A"), reading([["C", 5]], "A")];
    expect(safeTogether(readings)).toBe(true);
    expect(safeTogether([readings[0], { ...readings[1], pieces: [["E", "W"]] }])).toBe(false);
  });

  it("checks figures for several groups shown at an earlier reading too", () => {
    const team = { ...reading([["A", 10], ["R", 3], ["S", 2], [null, 10]], "A"), pieces: [["R", "S"]] };
    // The team moved by 5 and the total by 6, so one person outside the team stands alone.
    const six = reading([["R", 1], ["S", 4], [null, 1]], "A");
    expect(safeTogether([team, { ...six, pieces: [["R", "S"]] }])).toBe(false);
    expect(safeTogether([team, six])).toBe(true);
    expect(safeTogether([team, { ...reading([["R", 1], ["S", 4], [null, 5]], "A"), pieces: [["R", "S"]] }])).toBe(true);
    // One of its groups never shows alone afterwards.
    expect(safeTogether([team, reading([["R", 6]], "A", "R")])).toBe(false);
  });

  it("agrees with adding and subtracting every figure, over many made-up surveys", () => {
    const pick = numbers(7);
    const seen = { safe: 0, unsafe: 0 };
    for (let run = 0; run < 1500; run++) {
      const sizes = [0, 0, 1, 2, 4, 5, 6];
      const readings = Array.from({ length: 1 + pick(3) }, (): Cells => ({
        added: (["A", "B", null] as const).map((g): [string | null, number] => [g, sizes[pick(sizes.length)]]),
        shown: ["A", "B"].filter(() => pick(2)),
        ...(pick(6) ? {} : { hidden: true as const }),
      }));
      const safe = smallestDifference(readings) >= 5;
      seen[safe ? "safe" : "unsafe"]++;
      expect(safeTogether(readings), JSON.stringify(readings)).toBe(safe);
    }
    expect(Math.min(seen.safe, seen.unsafe)).toBeGreaterThan(50);
  });
});

describe("holdBackNew", () => {
  it("never lets a survey read again and again give away 1 to 4 people, and never drops a group it showed", () => {
    const pick = numbers(11);
    const ids = ["s1", "s2"];
    for (let run = 0; run < 150; run++) {
      const responses: Parameters<typeof readingOf>[1] = [];
      const history: Reading[] = [];
      for (let step = 0; step < 3; step++) {
        const joined = 5 + pick(8);
        for (let n = 0; n < joined; n++) {
          responses.push({
            groupTag: ["A", "B", "C", null][pick(4)],
            answers: ids.map((itemId) => ({ itemId, rating: pick(5) ? 1 + pick(5) : null, dontKnow: false, comment: null })),
          });
        }
        const sizes = new Map<string | null, number>();
        for (const r of responses) sizes.set(r.groupTag, (sizes.get(r.groupTag) ?? 0) + 1);
        const would = new Map([...groupsToShow(sizes)].map((g) => [g, new Set<string>()]));
        const shown = holdBackNew(history, responses, ids, would);
        for (const g of would.keys()) if (history.some((h) => h.responses.shown.includes(g))) expect(shown.has(g)).toBe(true);
        const next = readingOf(history, responses, ids, shown);
        if (safeBeside(history, next, ids)) history.push(next);
      }
      for (const id of [null, ...ids]) {
        const readings = history.map((h) => (id === null ? h.responses : (h.items[id] ?? h.responses)));
        expect(smallestDifference(readings)).toBeGreaterThanOrEqual(5);
      }
    }
  });
});

describe("keepSafe", () => {
  it("drops the smallest first, but keeps one that wasn't the problem", () => {
    const size = (k: string) => ({ a: 5, b: 6, c: 7 })[k]!;
    expect(keepSafe(["a", "b", "c"], size, (kept) => !kept.includes("b")).sort()).toEqual(["a", "c"]);
  });
});
