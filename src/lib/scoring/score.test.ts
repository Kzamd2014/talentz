import { describe, expect, it } from "vitest";
import {
  ANONYMITY_FLOOR,
  byLargestGap,
  compareScores,
  gap,
  groupsToShow,
  mean,
  type ScoringAnswer,
  type ScoringResponse,
  score,
  scoreItem,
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
    expect(s).toEqual({ itemId: "a", rated: 3, dontKnow: 1, mean: 4.33, distribution: [0, 0, 0, 2, 1] });
  });
  it("gives no score to an item with only Don't know or no answers", () => {
    expect(scoreItem("a", [dk("a"), dk("a")])).toEqual({ itemId: "a", rated: 0, dontKnow: 2, mean: null, distribution: [0, 0, 0, 0, 0] });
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
