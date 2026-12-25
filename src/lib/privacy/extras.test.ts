import { describe, expect, it } from "vitest";
import { type AskedExtra, bandOf, discloseExtra, type ExtraFigure, nextBatch } from "./extras";

const CHOICE: AskedExtra = { id: "c", text: "Pick one", type: "choice", options: ["A", "B", "C"] };
const SCORE: AskedExtra = { id: "r", text: "How likely?", type: "recommend" };
/** Answers from counts: [3, 1] is three people picking option 0 and one picking 1. */
const picked = (counts: number[]) => counts.flatMap((n, option) => Array<number>(n).fill(option));
/** People in the high, middle and low bands. */
const scored = (high: number, middle: number, low: number) => [...Array(high).fill(10), ...Array(middle).fill(7), ...Array(low).fill(3)] as number[];
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

const choice = (counts: number[], unsaid = 0) => discloseExtra({ ...CHOICE, options: counts.map((_, n) => `Option ${n}`) }, picked(counts), sum(counts) + unsaid);
const recommend = (high: number, middle: number, low: number, unsaid = 0) => discloseExtra(SCORE, scored(high, middle, low), high + middle + low + unsaid);
const counts = (f: ExtraFigure) => (f.type === "choice" && f.state === "ready" ? f.options.map((o) => o.count) : f.state);

describe("single-choice questions", () => {
  it("show nothing until 5 people have answered, without saying how many did", () => {
    const figure = choice([4, 0, 0], 20);
    expect(figure).toEqual({ id: "c", text: "Pick one", type: "choice", state: "withheld" });
  });

  it("show choices with 5 or more, and not the ones with fewer", () => {
    expect(counts(choice([12, 8, 3, 4]))).toEqual([12, 8, null, null]);
  });

  it("leave out one more when the rest could be worked out by subtracting", () => {
    // 20 people: 12 and 5 shown would leave 3 for the last.
    expect(counts(choice([12, 5, 3]))).toEqual([12, null, null]);
    // The one person who preferred not to say counts as left over too.
    expect(counts(choice([12, 5, 0], 1))).toEqual([12, null, null]);
  });

  it("say 0 only when the shown choices are everyone", () => {
    expect(counts(choice([12, 8, 0]))).toEqual([12, 8, 0]);
    expect(counts(choice([12, 0, 6], 5))).toEqual([12, null, 6]);
  });

  it("show nothing when no choice can be shown", () => {
    expect(counts(choice([4, 4, 4]))).toBe("withheld");
    expect(counts(choice([9, 1, 0]))).toBe("withheld");
  });

  it("never show 1 to 4 people, or leave them to subtract, in any split of up to 14 people", () => {
    for (let a = 0; a <= 14; a++)
      for (let b = 0; a + b <= 14; b++)
        for (let c = 0; a + b + c <= 14; c++)
          for (const unsaid of [0, 1, 5]) {
            const total = a + b + c + unsaid;
            const figure = choice([a, b, c], unsaid);
            if (figure.type !== "choice" || figure.state !== "ready") continue;
            const shown = figure.options.flatMap((o) => (o.count === null ? [] : [o.count]));
            for (const n of [...shown, total - sum(shown)]) expect(n === 0 || n >= 5, `${a} ${b} ${c} +${unsaid}`).toBe(true);
          }
  });
});

/** Every way to split n people into `parts`. */
const splits = (n: number, parts: number): number[][] =>
  parts === 1 ? [[n]] : Array.from({ length: n + 1 }, (_, i) => splits(n - i, parts - 1).map((rest) => [i, ...rest])).flat();

describe("what a careful reader can work out", () => {
  // Every set of answers, grouped by what the report says about it. In no group may an
  // answer have been given by 1 to 4 people every time: that would be the answer worked out.
  it.each([
    ["a choice of two", 20, 2, (c: number[], unsaid: number) => choice(c, unsaid)],
    ["a choice of three", 16, 3, (c: number[], unsaid: number) => choice(c, unsaid)],
    ["a recommend score", 24, 3, ([h, m, l]: number[], unsaid: number) => recommend(h, m, l, unsaid)],
  ])("never pins down 1 to 4 people: %s", (_, most, parts, figure) => {
    const range = new Map<string, { low: number[]; high: number[] }>();
    for (let n = 5; n <= most; n++)
      for (const split of splits(n, parts + 1)) {
        // The last part is the people who preferred not to say.
        const says = `${n} ${JSON.stringify(figure(split.slice(0, parts), split[parts]))}`;
        const r = range.get(says) ?? { low: split, high: split };
        range.set(says, { low: r.low.map((x, k) => Math.min(x, split[k])), high: r.high.map((x, k) => Math.max(x, split[k])) });
      }
    const pinned = [...range].filter(([, r]) => r.low.some((x, k) => x >= 1 && r.high[k] <= 4)).map(([says]) => says);
    expect(pinned).toEqual([]);
  });
});

describe("recommend scores", () => {
  it("put 9 and 10, 7 and 8, and 0 to 6 in bands", () => {
    expect([10, 9, 8, 7, 6, 0].map(bandOf)).toEqual(["high", "high", "middle", "middle", "low", "low"]);
  });

  it("are the percentage in the high band minus the low", () => {
    expect(recommend(10, 5, 5)).toMatchObject({ state: "ready", score: 25, bands: { high: 10, middle: 5, low: 5 }, from: 20 });
    expect(recommend(5, 0, 5)).toMatchObject({ score: 0 });
    expect(Object.is((recommend(5, 0, 5) as { score: number }).score, -0)).toBe(false);
  });

  it("hide every band when one is too small, and keep the score only where any band could hold 5", () => {
    expect(recommend(8, 4, 8)).toMatchObject({ score: 0, bands: null });
    // 11 high and 1 middle: a score of 92 from 12 people would say exactly that.
    expect(recommend(11, 1, 0).state).toBe("withheld");
    expect(recommend(9, 1, 2).state).toBe("withheld");
  });

  it("are left out when 1 to 4 people preferred not to say, because a score can give that number away", () => {
    // Every way to get 42 from 20 people has exactly one person who didn't say.
    expect(recommend(10, 7, 2, 1).state).toBe("withheld");
    expect(recommend(10, 5, 5, 4).state).toBe("withheld");
    expect(recommend(10, 5, 5, 5)).toMatchObject({ score: 25, bands: { high: 10, middle: 5, low: 5 } });
  });
});

describe("who is counted", () => {
  const ids = (n: number, from = 0) => Array.from({ length: n }, (_, k) => `r${k + from}`);

  it("is everyone at the first close, however few", () => {
    expect(nextBatch(ids(6), [], true)).toEqual(new Set(ids(6)));
    expect(nextBatch(ids(6), [], false)).toBeNull();
    expect(nextBatch([], [], true)).toBeNull();
  });

  it("is only new people after that, and only 20 or more of them", () => {
    expect(nextBatch(ids(25), ids(6), true)).toBeNull();
    expect(nextBatch(ids(26), ids(6), true)).toEqual(new Set(ids(20, 6)));
    expect(nextBatch(ids(20), [], false)).toEqual(new Set(ids(20)));
  });
});
