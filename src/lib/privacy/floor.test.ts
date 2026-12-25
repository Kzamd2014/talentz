import { describe, expect, it } from "vitest";
import type { ScoringAnswer, ScoringCompetency, ScoringItem, ScoringResponse } from "@/lib/scoring/score";
import {
  ANONYMITY_FLOOR,
  commentMayShow,
  commentWritersToShow,
  countFor,
  discloseGroups,
  discloseRaters,
  comparisonGroups,
  measureShown,
  groupsToShow,
  mayReplace,
  passesFloor,
  passesFloorWithManager,
  piecesToShow,
  safeShift,
  setsToShow,
  statementsToWithhold,
} from "./floor";

describe("floor constants and small rules", () => {
  it("uses a floor of 5", () => expect(ANONYMITY_FLOOR).toBe(5));
  it("passesFloor is true from 5", () => {
    expect([0, 4, 5, 6].map(passesFloor)).toEqual([false, false, true, true]);
  });
  it("a manager who rated needs one more than the floor", () => {
    expect([4, 5, 6].map(passesFloorWithManager)).toEqual([false, false, true]);
  });
  it("safeShift allows 0 or a move of 5 or more, either way", () => {
    expect([-5, -4, -1, 0, 1, 4, 5].map(safeShift)).toEqual([true, false, false, true, false, false, true]);
  });
  it("countFor leaves the practitioner's count alone and masks small counts for shared audiences", () => {
    expect([1, 4, 5, 9, null].map((n) => countFor(n, "practitioner"))).toEqual([1, 4, 5, 9, null]);
    expect([1, 4, 5, 9, null].map((n) => countFor(n, "shared"))).toEqual([null, null, 5, 9, null]);
  });
});

describe("groupsToShow", () => {
  const sizes = (entries: [string | null, number][]) => new Map<string | null, number>(entries);

  it("withholds groups under the floor", () => {
    // Sales (2) and Fin (3) are withheld; together they are 5, so the others can show.
    expect([...groupsToShow(sizes([["Ops", 5], ["Sales", 2], ["HR", 6], ["Fin", 3]]))].sort()).toEqual(["HR", "Ops"]);
  });

  it("withholds a big group too when the rest could be worked out by subtraction", () => {
    // Overall 8 = Ops 6 + Sales 2. Showing Ops would reveal Sales.
    expect([...groupsToShow(sizes([["Ops", 6], ["Sales", 2]]))]).toEqual([]);
    // Ops 5, Sales 4, HR 6: Sales alone would be exposed, so Ops goes too.
    expect([...groupsToShow(sizes([["Ops", 5], ["Sales", 4], ["HR", 6]]))]).toEqual(["HR"]);
    // Untagged responses count as left over too.
    expect([...groupsToShow(sizes([["Ops", 7], [null, 3]]))]).toEqual([]);
    // Withholding the smallest shown group is enough here: left over 2 + 5 = 7.
    expect([...groupsToShow(sizes([["Ops", 9], ["Sales", 5], ["HR", 2]]))]).toEqual(["Ops"]);
  });

  it("shows every group when nothing small is left over", () => {
    expect([...groupsToShow(sizes([["Ops", 5], ["Sales", 5]]))].sort()).toEqual(["Ops", "Sales"]);
    expect([...groupsToShow(sizes([["Ops", 5], ["Sales", 3], ["HR", 2]]))]).toEqual(["Ops"]);
  });

  it("shows a single group that is everyone", () => {
    expect([...groupsToShow(sizes([["Ops", 7]]))]).toEqual(["Ops"]);
  });
  it("shows nothing when nobody is tagged", () => {
    expect([...groupsToShow(sizes([[null, 8]]))]).toEqual([]);
  });
  it("shows a group when untagged responses left over reach the floor", () => {
    expect([...groupsToShow(sizes([["Ops", 5], [null, 5]]))]).toEqual(["Ops"]);
    expect([...groupsToShow(sizes([["Ops", 5], [null, 4]]))]).toEqual([]);
  });
  it("counts several small groups together as the left-over set", () => {
    expect([...groupsToShow(sizes([["Ops", 6], ["A", 3], ["B", 2]]))]).toEqual(["Ops"]);
    expect([...groupsToShow(sizes([["Ops", 6], ["A", 2], ["B", 2]]))]).toEqual([]);
  });
});

describe("commentWritersToShow", () => {
  const by = (language: string, ...people: string[]) => people.map((responseId) => ({ responseId, language }));

  it("shows a language only when 5 different people wrote in it, the main language included", () => {
    expect(commentWritersToShow([...by("es", "a", "b", "c", "d", "e"), ...by("en", "f", "g", "h", "i")])).toEqual({ es: ["a", "b", "c", "d", "e"] });
  });

  it("counts people, not comments", () => {
    expect(commentWritersToShow(by("en", "a", "a", "a", "b", "b", "b"))).toEqual({});
  });

  it("never shows comments whose language isn't clear, however many", () => {
    expect(commentWritersToShow(by("x-unclear", "a", "b", "c", "d", "e", "f"))).toEqual({});
  });

  it("adds new writers to a language already shown only 5 or more at a time, by person", () => {
    const before = { es: ["a", "b", "c", "d", "e"] };
    expect(commentWritersToShow(by("es", "a", "b", "c", "d", "e", "f"), before)).toEqual(before);
    expect(commentWritersToShow(by("es", "a", "b", "c", "d", "f"), before)).toEqual(before);
    expect(commentWritersToShow(by("es", "a", "b", "c", "d", "e", "f", "g", "h", "i", "j"), before).es).toHaveLength(10);
    const both = commentWritersToShow([...by("es", "a", "b", "c", "d", "e", "f"), ...by("en", "p", "q", "r", "s", "t")], before);
    expect(both).toEqual({ ...before, en: ["p", "q", "r", "s", "t"] });
  });

  it("holds back a fifth writer when the other four had been seen, and still shows none of them", () => {
    const seen = { es: ["a", "b", "c", "d"] };
    const writers = commentWritersToShow(by("es", "a", "b", "c", "d", "e"), seen);
    expect(writers).toEqual(seen);
    expect(commentMayShow({ responseId: "a", language: "es" }, writers)).toBe(false);
    expect(commentMayShow({ responseId: "a", language: "fr" }, writers)).toBe(false);
  });
});

describe("statementsToWithhold", () => {
  const groups = (entries: [string, [string, number][]][]) => new Map(entries.map(([g, e]) => [g, new Map(e)]));

  it("leaves a statement out of a group with fewer than 5 ratings on it", () => {
    const out = statementsToWithhold(["s1", "s2"], new Map([["s1", 15], ["s2", 10]]), groups([["Ops", [["s1", 4], ["s2", 5]]], ["HR", [["s1", 6], ["s2", 5]]]]));
    expect([...out.get("Ops")!]).toEqual(["s1"]);
    expect([...out.get("HR")!]).toEqual([]);
  });

  it("leaves a statement out when the remaining ratings could be worked out by subtraction", () => {
    // 6 rated S overall; Ops rated it 5 times and Sales once. Showing Ops on S would reveal that one rating.
    const out = statementsToWithhold(["S"], new Map([["S", 6]]), groups([["Ops", [["S", 5]]], ["Sales", [["S", 1]]]]));
    expect([...out.get("Ops")!]).toEqual(["S"]);
    expect([...out.get("Sales")!]).toEqual(["S"]);
  });

  it("keeps a statement when nothing small is left over", () => {
    const out = statementsToWithhold(["S"], new Map([["S", 15]]), groups([["Ops", [["S", 10]]], ["Sales", [["S", 5]]]]));
    expect([...out.get("Ops")!]).toEqual([]);
    expect([...out.get("Sales")!]).toEqual([]);
    // Leaving out the smallest counted group is enough: left over 2 + 5 = 7.
    const some = statementsToWithhold(["S"], new Map([["S", 16]]), groups([["Ops", [["S", 9]]], ["Sales", [["S", 5]]]]));
    expect([...some.get("Ops")!]).toEqual([]);
    expect([...some.get("Sales")!]).toEqual(["S"]);
  });
});

describe("mayReplace", () => {
  const counts = (total: number, groups: Record<string, number> = {}) => ({ total, groups: new Map(Object.entries(groups)) });

  it("allows no change, or a change of 5 or more, everywhere", () => {
    expect(mayReplace(counts(10, { A: 5, B: 5 }), counts(10, { A: 5, B: 5 }))).toBe(true);
    expect(mayReplace(counts(10, { A: 5, B: 5 }), counts(15, { A: 10, B: 5 }))).toBe(true);
  });
  it("refuses a total that moved by 1 to 4", () => {
    for (const total of [11, 14]) expect(mayReplace(counts(10), counts(total))).toBe(false);
  });
  it("refuses when one group moved by 1 to 4, even if the total moved by 5 or more", () => {
    expect(mayReplace(counts(11, { A: 6, B: 5 }), counts(18, { A: 8, B: 10 }))).toBe(false);
  });
  it("refuses when everyone outside the groups shown both times moved by 1 to 4", () => {
    expect(mayReplace(counts(10, { A: 5 }), counts(17, { A: 10 }))).toBe(false);
    // A newly shown group doesn't hide how few came from outside the others.
    expect(mayReplace(counts(10, { A: 10 }), counts(17, { A: 15, B: 5 }))).toBe(false);
  });
});

describe("setsToShow with a manager (360)", () => {
  const OTHER = "other_raters";
  const c = (key: "peer" | "direct_report" | "other_raters", n: number, managers = 0) => ({ key, n, managers });
  const show = (cands: ReturnType<typeof c>[], outside?: { n: number; managers: number }) => setsToShow(cands, outside, OTHER);

  it("needs 5 in a set and 0 or 5+ left over", () => {
    expect([...show([c("peer", 4), c("direct_report", 0), c("other_raters", 1, 1)])]).toEqual([]);
    expect([...show([c("peer", 5), c("direct_report", 0), c("other_raters", 0)])]).toEqual(["peer"]);
    // One small group left over: the smallest shown group is folded in.
    expect([...show([c("peer", 5), c("direct_report", 6), c("other_raters", 1, 0)])]).toEqual(["direct_report"]);
  });

  it("never leaves the manager alone outside the shown sets, whatever their number", () => {
    // 1 manager, 5 peers, 5 direct reports: showing both groups would leave the manager.
    expect([...show([c("peer", 5), c("direct_report", 5), c("other_raters", 1, 1)])]).toEqual(["peer"]);
    // 1 manager and 10 peers: peers can't show, or All minus Peers is the manager.
    expect(show([c("peer", 10), c("direct_report", 0), c("other_raters", 1, 1)]).size).toBe(0);
    // 6 managers beside 5 peers: still the manager alone by subtraction.
    expect(show([c("peer", 5), c("direct_report", 0), c("other_raters", 6, 6)]).size).toBe(0);
    // Other raters made only of managers never shows.
    expect(show([c("peer", 5), c("direct_report", 5), c("other_raters", 5, 5)]).has("other_raters")).toBe(false);
  });

  it("shows Other raters with the manager mixed in, but never alone", () => {
    expect([...show([c("peer", 5), c("direct_report", 0), c("other_raters", 5, 1)])].sort()).toEqual(["other_raters", "peer"]);
    expect([...show([c("peer", 0), c("direct_report", 0), c("other_raters", 8, 1)])]).toEqual([]);
  });

  it("counts what can never show as left over", () => {
    expect([...show([c("peer", 5)], { n: 3, managers: 0 })]).toEqual([]);
    expect([...show([c("peer", 5)], { n: 5, managers: 5 })]).toEqual([]);
    expect([...show([c("peer", 5)], { n: 5, managers: 1 })]).toEqual(["peer"]);
  });
});

/**
 * The rules above replaced four hand-written copies of one loop (groupsToShow,
 * piecesToShow, statementsToWithhold in score.ts and teams.ts, and a separate
 * setsToShow). These oracles are those copies, kept word for word, and the
 * tests below check the merged rule gives the same answer across many shapes.
 */
describe("the merged rule matches the four originals", () => {
  const FLOOR = 5;
  const oracleGroupsToShow = (groupSizes: Map<string | null, number>): Set<string> => {
    const total = [...groupSizes.values()].reduce((a, b) => a + b, 0);
    const shown = [...groupSizes.entries()]
      .filter((e): e is [string, number] => e[0] !== null && e[1] >= FLOOR)
      .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
    let leftOver = total - shown.reduce((n, [, size]) => n + size, 0);
    while (leftOver > 0 && leftOver < FLOOR && shown.length > 0) leftOver += shown.shift()![1];
    return new Set(shown.map(([name]) => name));
  };
  const oraclePiecesToShow = (total: number, known: number, pieces: Map<string, number>): Set<string> => {
    const shown = [...pieces].filter(([, n]) => n >= FLOOR).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
    let leftOver = total - known - shown.reduce((n, [, size]) => n + size, 0);
    while (leftOver > 0 && leftOver < FLOOR && shown.length > 0) leftOver += shown.shift()![1];
    return new Set(shown.map(([k]) => k));
  };
  const oracleStatementsToWithhold = (
    itemIds: string[],
    totalRated: Map<string, number>,
    groupRated: Map<string, Map<string, number>>,
  ): Map<string, Set<string>> => {
    const withheld = new Map([...groupRated.keys()].map((g) => [g, new Set<string>()]));
    for (const itemId of itemIds) {
      const counted = [...groupRated.entries()]
        .map(([g, rated]) => [g, rated.get(itemId) ?? 0] as const)
        .filter(([, n]) => n >= FLOOR)
        .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
      let leftOver = (totalRated.get(itemId) ?? 0) - counted.reduce((n, [, size]) => n + size, 0);
      while (leftOver > 0 && leftOver < FLOOR && counted.length > 0) leftOver += counted.shift()![1];
      const keep = new Set(counted.map(([g]) => g));
      for (const [g, set] of withheld) if (!keep.has(g)) set.add(itemId);
    }
    return withheld;
  };
  const oracleSetsToShow = (
    candidates: { key: string; n: number; managers: number }[],
    outside = { n: 0, managers: 0 },
  ): Set<string> => {
    const total = outside.n + candidates.reduce((n, c) => n + c.n, 0);
    const managers = outside.managers + candidates.reduce((n, c) => n + c.managers, 0);
    const shown = candidates.filter((c) => c.n >= FLOOR && c.n > c.managers).sort((x, y) => x.n - y.n || x.key.localeCompare(y.key));
    const left = () => total - shown.reduce((n, c) => n + c.n, 0);
    const leftManagers = () => managers - shown.reduce((n, c) => n + c.managers, 0);
    while (shown.length && left() > 0 && (left() < FLOOR || left() === leftManagers())) shown.shift();
    if (shown.length === 1 && shown[0].key === "other_raters") shown.pop();
    return new Set(shown.map((c) => c.key));
  };

  // A small seeded generator, so a failure repeats.
  const rng = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const int = (r: () => number, max: number) => Math.floor(r() * (max + 1));
  const same = (a: Set<string>, b: Set<string>) => expect([...a].sort()).toEqual([...b].sort());

  it("groupsToShow", () => {
    const r = rng(1);
    for (let i = 0; i < 4000; i++) {
      const sizes = new Map<string | null, number>();
      for (const name of ["A", "B", "C", "D", null].slice(0, 1 + int(r, 4))) sizes.set(name, int(r, 12));
      same(groupsToShow(sizes), oracleGroupsToShow(sizes));
    }
  });

  it("piecesToShow", () => {
    const r = rng(2);
    for (let i = 0; i < 4000; i++) {
      const pieces = new Map<string, number>();
      for (const name of ["a", "b", "c", "d"].slice(0, 1 + int(r, 3))) pieces.set(name, int(r, 12));
      const inPieces = [...pieces.values()].reduce((a, b) => a + b, 0);
      const known = int(r, 10);
      const total = known + inPieces + int(r, 8);
      same(piecesToShow(total, known, pieces), oraclePiecesToShow(total, known, pieces));
    }
  });

  it("statementsToWithhold", () => {
    const r = rng(3);
    for (let i = 0; i < 3000; i++) {
      const items = ["s1", "s2", "s3"].slice(0, 1 + int(r, 2));
      const names = ["A", "B", "C"].slice(0, 1 + int(r, 2));
      const groupRated = new Map(names.map((g) => [g, new Map(items.map((s) => [s, int(r, 10)] as const))]));
      const totalRated = new Map(
        items.map((s) => [s, [...groupRated.values()].reduce((n, m) => n + (m.get(s) ?? 0), 0) + int(r, 8)] as const),
      );
      const got = statementsToWithhold(items, totalRated, groupRated);
      const want = oracleStatementsToWithhold(items, totalRated, groupRated);
      expect([...got.keys()]).toEqual([...want.keys()]);
      for (const g of want.keys()) same(got.get(g)!, want.get(g)!);
    }
  });

  it("setsToShow, with managers and the not-alone rule", () => {
    const r = rng(4);
    for (let i = 0; i < 4000; i++) {
      const keys = ["peer", "direct_report", "other_raters"];
      const candidates = keys.map((key) => {
        const n = int(r, 10);
        return { key, n, managers: key === "other_raters" || r() < 0.2 ? int(r, n) : 0 };
      });
      const outside = r() < 0.5 ? { n: 0, managers: 0 } : { n: int(r, 6), managers: 0 };
      same(setsToShow(candidates, outside, "other_raters"), oracleSetsToShow(candidates, outside));
    }
  });
});

const comps: ScoringCompetency[] = [{ id: "c1", name: "Skill", targetLevel: 4 }];
const items: ScoringItem[] = [
  { id: "a", competencyId: "c1", type: "rating" },
  { id: "b", competencyId: "c1", type: "rating" },
];
const rate = (itemId: string, rating: number): ScoringAnswer => ({ itemId, rating, dontKnow: false, comment: null });
const dk = (itemId: string): ScoringAnswer => ({ itemId, rating: null, dontKnow: true, comment: null });
const many = (n: number, answers: ScoringAnswer[], groupTag: string | null): ScoringResponse[] =>
  Array.from({ length: n }, () => ({ groupTag, answers }));

describe("discloseGroups", () => {
  it("shows a group that passes the floor, withholds the ones that don't, and always shows everyone", () => {
    // HR (2) is too small. Showing Ops (7) and Sales (5) would leave HR's 2 to be worked out, so Sales goes too.
    const responses = [...many(7, [rate("a", 4), rate("b", 3)], "Ops"), ...many(5, [rate("a", 2), rate("b", 2)], "Sales"), ...many(2, [rate("a", 5), rate("b", 5)], "HR")];
    const { scores, groups } = discloseGroups(comps, items, responses);
    expect(scores.responses).toBe(14);
    expect(groups.map((g) => [g.name, g.shown])).toEqual([["HR", false], ["Ops", true], ["Sales", false]]);
  });

  it("withholds a big group when the rest could be worked out by subtraction", () => {
    const responses = [...many(6, [rate("a", 4), rate("b", 3)], "Ops"), ...many(2, [rate("a", 5), rate("b", 5)], "HR")];
    const { groups } = discloseGroups(comps, items, responses);
    expect(groups.every((g) => !g.shown)).toBe(true);
  });

  it("leaves a statement out of a group's figures when too few in it rated it", () => {
    // Ops has 6 responses but only 4 rated statement b (two chose Don't know).
    const ops = [...many(4, [rate("a", 4), rate("b", 3)], "Ops"), ...many(2, [rate("a", 4), dk("b")], "Ops")];
    const sales = many(5, [rate("a", 2), rate("b", 2)], "Sales");
    const { groups } = discloseGroups(comps, items, [...ops, ...sales]);
    const opsGroup = groups.find((g) => g.name === "Ops");
    expect(opsGroup?.shown).toBe(true);
    if (opsGroup?.shown) {
      const b = opsGroup.scores.competencies[0].items.find((i) => i.itemId === "b")!;
      expect(b.mean).toBeNull();
      expect(b.rated).toBe(0);
    }
  });

  it("never shows a group figure built from fewer than 5 ratings on a statement", () => {
    const r = rng(9);
    for (let i = 0; i < 300; i++) {
      const responses: ScoringResponse[] = [];
      for (const tag of ["A", "B", "C", null]) {
        const n = int(r, 9);
        for (let k = 0; k < n; k++) responses.push({ groupTag: tag, answers: [r() < 0.3 ? dk("a") : rate("a", 1 + int(r, 4)), r() < 0.3 ? dk("b") : rate("b", 1 + int(r, 4))] });
      }
      const { groups } = discloseGroups(comps, items, responses);
      for (const g of groups) {
        if (!g.shown) continue;
        for (const it of g.scores.competencies[0].items) expect(it.suppressed || it.rated >= ANONYMITY_FLOOR).toBe(true);
      }
    }
  });
  function rng(seed: number) {
    return () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
  }
  function int(r: () => number, max: number) {
    return Math.floor(r() * (max + 1));
  }
});

describe("discloseRaters", () => {
  type K = "peer" | "direct_report" | "other_raters";
  const keys: K[] = ["peer", "direct_report", "other_raters"];
  const rater = (set: K, manager: boolean, answers: ScoringAnswer[]) => ({ set, manager, answers });
  const run = (raters: ReturnType<typeof rater>[]) => discloseRaters({ competencies: comps, items, raters, keys, notAlone: "other_raters" });

  it("shows All raters, and a set only with 5 or more and nothing awkward left over", () => {
    const raters = [
      ...Array.from({ length: 5 }, () => rater("peer", false, [rate("a", 4), rate("b", 4)])),
      ...Array.from({ length: 5 }, () => rater("direct_report", false, [rate("a", 3), rate("b", 3)])),
    ];
    const { all, groups } = run(raters);
    expect(all.responses).toBe(10);
    expect(groups.map((g) => g.key)).toEqual(["peer", "direct_report"]);
  });

  it("folds a lone manager into the left-over, so no set is shown that would reveal them", () => {
    const raters = [
      ...Array.from({ length: 5 }, () => rater("peer", false, [rate("a", 4), rate("b", 4)])),
      rater("other_raters", true, [rate("a", 5), rate("b", 5)]),
    ];
    const { groups } = run(raters);
    expect(groups).toEqual([]);
  });

  it("leaves a statement out of All raters when only the manager rated it", () => {
    const raters = [
      ...Array.from({ length: 5 }, () => rater("peer", false, [rate("a", 4), dk("b")])),
      rater("other_raters", true, [rate("a", 4), rate("b", 5)]),
    ];
    const { all } = run(raters);
    const b = all.competencies[0].items.find((i) => i.itemId === "b")!;
    expect(b.mean).toBeNull();
  });
});

describe("comparisonGroups", () => {
  const sizes = (entries: [string, number][]) => new Map(entries);

  it("shows groups of 5 or more and combines the rest into Other of 5 or more", () => {
    expect(comparisonGroups(sizes([["Ops", 6], ["Sales", 7], ["HR", 3], ["Fin", 2]]))).toEqual({ shown: ["Ops", "Sales"], other: 5 });
    expect(comparisonGroups(sizes([["Ops", 6], ["Sales", 7]]))).toEqual({ shown: ["Ops", "Sales"], other: 0 });
  });

  it("never leaves an Other of 1 to 4", () => {
    // Other would be 4, so the smallest shown group joins it.
    expect(comparisonGroups(sizes([["Ops", 5], ["Sales", 8], ["HR", 4]]))).toEqual({ shown: ["Sales"], other: 9 });
  });

  it("shows nothing with fewer than two rows to compare", () => {
    expect(comparisonGroups(sizes([["Ops", 9]]))).toBeNull();
    expect(comparisonGroups(sizes([["Ops", 6], ["Sales", 3]]))).toBeNull();
    expect(comparisonGroups(sizes([["Ops", 4], ["Sales", 4]]))).toBeNull();
    expect(comparisonGroups(sizes([]))).toBeNull();
  });
});

describe("measureShown", () => {
  it("needs the floor in the measure and outside it", () => {
    expect([[4, 20], [5, 20], [5, 9], [5, 10], [16, 20], [15, 20]].map(([n, t]) => measureShown(n, t))).toEqual([false, true, false, true, false, true]);
  });
});
