import { describe, expect, it } from "vitest";
import type { Results } from "@/lib/data/results";
import { compareStages, headline, NOT_PROOF, signed, type StageResults, whatChanged } from "./compare";
import type { PeopleStage } from "./stages";

/** Released results: each area's statements with their score, null when held back. */
function survey(stage: PeopleStage, areas: Record<string, Record<string, number | null>>): StageResults {
  const items: { id: string; text: string; competencyId: string }[] = [];
  const competencies = Object.entries(areas).map(([name, statements]) => ({
    name,
    competencyId: `${stage}-${name}`,
    mean: 1.11,
    items: Object.entries(statements).map(([text, mean]) => {
      const id = `${stage}-${name}-${text}`;
      items.push({ id, text, competencyId: `${stage}-${name}` });
      return { itemId: id, mean };
    }),
  }));
  return { stage, results: { state: "ready", items, scores: { competencies } } as unknown as Extract<Results, { state: "ready" }> };
}

describe("comparing training surveys", () => {
  it("compares each area over the surveys that asked about it", () => {
    const c = compareStages([
      survey("before", { Know: { a: 2, b: 3 }, Use: { u: 2 } }),
      survey("after", { Know: { a: 4, b: 4 }, Program: { p: 4.5 } }),
      survey("later", { Know: { a: 3.5, b: 4 }, Use: { u: 3 } }),
    ]);
    expect(c.areas).toEqual([
      { name: "Know", points: [{ stage: "before", score: 2.5 }, { stage: "after", score: 4 }, { stage: "later", score: 3.75 }], change: 1.25, since: -0.25, leftOut: 0 },
      { name: "Use", points: [{ stage: "before", score: 2 }, { stage: "later", score: 3 }], change: 1, since: null, leftOut: 0 },
    ]);
    expect(c.once).toEqual([{ name: "Program", stage: "after", score: 1.11 }]);
    expect(headline(c)).toBe("Scores are higher than in the first survey in all 2 areas.");
    expect(whatChanged(c)[0]).toBe("Know moved most: 2.50 before the program, 3.75 some weeks later (+1.25).");
    expect(whatChanged(c)[1]).toContain("Know scored lower later than right after the program.");
  });

  it("leaves out reworded statements and ones held back in any survey, from every survey", () => {
    const c = compareStages([survey("before", { Know: { "Same  one": 2, held: null, old: 5 } }), survey("after", { know: { "same one": 3, held: 5, new: 1 } })]);
    expect(c.areas).toEqual([{ name: "Know", points: [{ stage: "before", score: 2 }, { stage: "after", score: 3 }], change: 1, since: null, leftOut: 3 }]);
  });

  it("doesn't compare an area with nothing in common, or a single survey", () => {
    const c = compareStages([survey("before", { Know: { a: 2 } }), survey("after", { Know: { b: 5 } })]);
    expect(c).toEqual({ areas: [], once: [], notComparable: ["Know"] });
    expect(headline(compareStages([survey("after", { Know: { a: 2 } })]))).toBe("There is nothing to compare yet.");
    expect(compareStages([])).toEqual({ areas: [], once: [], notComparable: [] });
  });

  it("says what moved in words, and never that training caused it", () => {
    const c = compareStages([survey("before", { A: { a: 2 }, B: { b: 4 }, C: { c: 3 } }), survey("later", { A: { a: 3 }, B: { b: 3.5 }, C: { c: 3.05 } })]);
    expect(headline(c)).toBe("Of 3 areas, scores are higher in 1, lower in 1 and about the same in 1.");
    expect(signed(-0.5)).toBe("\u22120.50");
    expect(NOT_PROOF).toContain("doesn't prove the training caused it");
  });
});
