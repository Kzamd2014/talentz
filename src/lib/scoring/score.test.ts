import { describe, expect, it } from "vitest";
import {
  ANONYMITY_FLOOR,
  byLargestGap,
  compareScores,
  gap,
  groupsToShow,
  mean,
  safeToUpdate,
  type ScoringAnswer,
  type ScoringResponse,
  score,
  scoreItem,
  statementsToWithhold,
} from "./score";

const rate = (itemId: string, rating: number): ScoringAnswer => ({ itemId, rating, dontKnow: false, comment: null });
const dk = (itemId: string): ScoringAnswer => ({ itemId, rating: null, dontKnow: true, comment: null });
const note = (itemId: string, comment: string): ScoringAnswer => ({ itemId, rating: null, dontKnow: false, comment });
const resp = (answers: ScoringAnswer[], groupTag: string | null = null): ScoringResponse => ({ groupTag, answers });

describe("mean and gap", () => {
  it("rounds to 2 places and handles no values", () => {
    expect(mean([4, 5, 5])).toBe(4.67);
    expect(mean([1, 2])).toBe(1.5);
    expect(mean([])).toBeNull();
  });
  it("is target minus score", () => {
    expect(gap(4, 3.25)).toBe(0.75);
    expect(gap(3, 3.5)).toBe(-0.5);
    expect(gap(null, 3)).toBeNull();
    expect(gap(4, null)).toBeNull();
  });
});

describe("scoreItem", () => {
  it("counts each rating and leaves out Don't know", () => {
    const s = scoreItem("a", [rate("a", 5), rate("a", 4), dk("a"), rate("a", 4), rate("b", 1)]);
    expect(s).toEqual({ itemId: "a", rated: 3, dontKnow: 1, mean: 4.33, distribution: [0, 0, 0, 2, 1], suppressed: false });
  });
  it("gives no score to an item with only Don't know or no answers", () => {
    expect(scoreItem("a", [dk("a"), dk("a")])).toEqual({ itemId: "a", rated: 0, dontKnow: 2, mean: null, distribution: [0, 0, 0, 0, 0], suppressed: false });
    expect(scoreItem("a", []).mean).toBeNull();
  });
  it("ignores ratings outside 1-5", () => {
    expect(scoreItem("a", [rate("a", 0), rate("a", 6), rate("a", 2.5), rate("a", 3)]).rated).toBe(1);
  });
});

describe("score", () => {
  const comps = [
    { id: "c1", name: "Clarity", targetLevel: 4 },
    { id: "c2", name: "Support", targetLevel: 4.5 },
    { id: "c3", name: "Empty", targetLevel: 3 },
    { id: "c4", name: "No target", targetLevel: null },
  ];
  const items = [
    { id: "a", competencyId: "c1", type: "rating" as const },
    { id: "b", competencyId: "c1", type: "rating" as const },
    { id: "c", competencyId: "c2", type: "rating" as const },
    { id: "d", competencyId: "c4", type: "rating" as const },
    { id: "q", competencyId: null, type: "comment" as const },
  ];
  const responses = [
    resp([rate("a", 5), rate("b", 2), rate("c", 3), rate("d", 4), note("q", "More time")]),
    resp([rate("a", 3), dk("b"), rate("c", 2), rate("d", 4)]),
    resp([rate("a", 4), dk("b"), dk("c"), rate("d", 5)]),
  ];
  const result = score(comps, items, responses);

  it("scores each competency as the mean of its statement scores", () => {
    const clarity = result.competencies.find((c) => c.name === "Clarity")!;
    // a = (5+3+4)/3 = 4, b = 2 (one rating), competency = (4+2)/2 = 3
    expect(clarity.items.map((i) => i.mean)).toEqual([4, 2]);
    expect(clarity).toMatchObject({ mean: 3, target: 4, gap: 1, rated: 4, dontKnow: 2, distribution: [0, 1, 1, 1, 1] });
    expect(result.competencies.find((c) => c.name === "Support")).toMatchObject({ mean: 2.5, gap: 2, dontKnow: 1 });
  });

  it("leaves empty competencies and missing targets without a score or gap", () => {
    expect(result.competencies.find((c) => c.name === "Empty")).toMatchObject({ mean: null, gap: null, rated: 0, items: [] });
    expect(result.competencies.find((c) => c.name === "No target")).toMatchObject({ mean: 4.33, gap: null });
  });

  it("gives an overall score across every statement, without comments", () => {
    // statement means: a 4, b 2, c 2.5, d 4.33
    expect(result.overall).toEqual({ mean: 3.21, rated: 9, dontKnow: 3, distribution: [0, 2, 2, 3, 2] });
    expect(result.responses).toBe(3);
  });

  it("sorts gaps largest first", () => {
    expect(byLargestGap(result.competencies).map((c) => c.name)).toEqual(["Support", "Clarity"]);
  });

  it("handles no responses at all", () => {
    const empty = score(comps, items, []);
    expect(empty.overall).toEqual({ mean: null, rated: 0, dontKnow: 0, distribution: [0, 0, 0, 0, 0] });
    expect(empty.competencies.every((c) => c.mean === null && c.gap === null)).toBe(true);
  });
});

describe("groupsToShow", () => {
  const sizes = (entries: [string | null, number][]) => new Map(entries);

  it("uses a floor of 5", () => expect(ANONYMITY_FLOOR).toBe(5));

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
});

describe("compareScores", () => {
  const comps = [
    { id: "c1", name: "Clarity", targetLevel: null },
    { id: "c2", name: "Support", targetLevel: null },
  ];
  const items = [
    { id: "a", competencyId: "c1", type: "rating" as const },
    { id: "b", competencyId: "c2", type: "rating" as const },
  ];
  it("shows the change per competency by name, and overall", () => {
    const before = score(comps, items, [resp([rate("a", 2), rate("b", 4)])]);
    const laterComps = [comps[1], comps[0], { id: "c3", name: "New", targetLevel: null }];
    const laterItems = [...items, { id: "c", competencyId: "c3", type: "rating" as const }];
    const after = score(laterComps, laterItems, [resp([rate("a", 3.0), rate("b", 4), rate("c", 5)])]);
    const result = compareScores(before, after);
    expect(result.rows).toEqual([
      { name: "Support", before: 4, after: 4, change: 0 },
      { name: "Clarity", before: 2, after: 3, change: 1 },
      { name: "New", before: null, after: 5, change: null },
    ]);
    expect(result.overall).toEqual({ name: "Overall", before: 3, after: 4, change: 1 });
  });
});

describe("item floor (minRated)", () => {
  const comps = [{ id: "c1", name: "Trust", targetLevel: 4 }];
  const items = [
    { id: "a", competencyId: "c1", type: "rating" as const },
    { id: "b", competencyId: "c1", type: "rating" as const },
  ];
  // Five people. On "a" everyone rates 4. On "b" four say Don't know and one rates 1.
  const responses = [
    resp([rate("a", 4), rate("b", 1)]),
    ...[1, 2, 3, 4].map(() => resp([rate("a", 4), dk("b")])),
  ];

  it("hides a statement rated by fewer than the floor, with its score and spread", () => {
    const s = scoreItem("b", responses.flatMap((r) => r.answers), ANONYMITY_FLOOR);
    expect(s).toEqual({ itemId: "b", rated: 1, dontKnow: 4, mean: null, distribution: [0, 0, 0, 0, 0], suppressed: true });
  });

  it("leaves a hidden statement out of competency and overall means, so it can't be worked out", () => {
    const s = score(comps, items, responses, ANONYMITY_FLOOR);
    expect(s.competencies[0].mean).toBe(4); // from "a" alone, not (4 + 1) / 2
    expect(s.competencies[0].rated).toBe(5);
    expect(s.competencies[0].distribution).toEqual([0, 0, 0, 5, 0]);
    expect(s.competencies[0].dontKnow).toBe(4);
    expect(s.overall.mean).toBe(4);
    expect(s.overall.rated).toBe(5);
  });

  it("gives no competency score when every statement is hidden", () => {
    const only = [items[1]];
    const s = score(comps, only, responses, ANONYMITY_FLOOR);
    expect(s.competencies[0].mean).toBeNull();
    expect(s.competencies[0].gap).toBeNull();
    expect(s.overall.mean).toBeNull();
  });

  it("shows a statement with exactly the floor of ratings", () => {
    const five = [1, 2, 3, 4, 5].map(() => resp([rate("b", 2)]));
    expect(scoreItem("b", five.flatMap((r) => r.answers), ANONYMITY_FLOOR).mean).toBe(2);
  });
});

describe("groupsToShow edge cases", () => {
  const sizes = (entries: [string | null, number][]) => new Map<string | null, number>(entries);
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

describe("safeToUpdate", () => {
  const counts = (total: number, groups: Record<string, number> = {}) => ({ total, groups: new Map(Object.entries(groups)) });

  it("allows no change, or a change of 5 or more, everywhere", () => {
    expect(safeToUpdate(counts(10, { A: 5, B: 5 }), counts(10, { A: 5, B: 5 }))).toBe(true);
    expect(safeToUpdate(counts(10, { A: 5, B: 5 }), counts(15, { A: 10, B: 5 }))).toBe(true);
  });
  it("refuses a total that moved by 1 to 4", () => {
    for (const total of [11, 14]) expect(safeToUpdate(counts(10), counts(total))).toBe(false);
  });
  it("refuses when one group moved by 1 to 4, even if the total moved by 5 or more", () => {
    expect(safeToUpdate(counts(11, { A: 6, B: 5 }), counts(18, { A: 8, B: 10 }))).toBe(false);
  });
  it("refuses when everyone outside the groups shown both times moved by 1 to 4", () => {
    expect(safeToUpdate(counts(10, { A: 5 }), counts(17, { A: 10 }))).toBe(false);
    // A newly shown group doesn't hide how few came from outside the others.
    expect(safeToUpdate(counts(10, { A: 10 }), counts(17, { A: 15, B: 5 }))).toBe(false);
  });
});
