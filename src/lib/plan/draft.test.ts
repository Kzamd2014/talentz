import { describe, expect, it } from "vitest";
import type { CompetencyScore } from "@/lib/scoring/score";
import { OTHER, type Theme } from "@/lib/themes/keywords";
import { draftPlan, LIMITS, MAX_ITEMS, validatePlan } from "./draft";

const comp = (name: string, mean: number | null, target: number | null): CompetencyScore => ({
  competencyId: name,
  name,
  target,
  mean,
  gap: target !== null && mean !== null ? Math.round((target - mean) * 100) / 100 : null,
  rated: 0,
  dontKnow: 0,
  distribution: [0, 0, 0, 0, 0],
  items: [],
});
const theme = (name: string, count: number): Theme => ({ name, count, keywords: [], examples: [] });

describe("draftPlan", () => {
  const suggestions = new Map([["Clarity", ["Agree the top three priorities.", "Check priorities weekly."]]]);

  it("starts from the largest gaps, with the template's ideas, then the biggest themes", () => {
    const plan = draftPlan(
      [comp("Support", 3.5, 4), comp("Clarity", 2.8, 4.5), comp("Growth", 4.2, 4), comp("Pay", 3, 4), comp("Trust", 3.9, 4)],
      [theme("Workload and time", 6), theme(OTHER, 9), theme("Communication", 3), theme("Recognition", 1)],
      suggestions,
    );
    expect(plan.items.map((i) => i.title)).toEqual([
      "Improve clarity",
      "Improve pay",
      "Improve support",
      "Follow up on comments about workload and time",
      "Follow up on comments about communication",
    ]);
    expect(plan.items[0].detail).toBe(
      "Scored 2.80 against a target of 4.50 (gap 1.70). Ideas: Agree the top three priorities. Check priorities weekly.",
    );
    expect(plan.items[1].detail).toContain("Talk with the team");
    expect(plan.items[3].detail).toBe("6 comments mention this. Share what you heard with the team and agree what to change.");
  });

  it("uses the lowest scores below 4 when no targets are set", () => {
    const plan = draftPlan([comp("A", 3.9, null), comp("B", 2.5, null), comp("C", 4.5, null), comp("D", null, null)], [], new Map());
    expect(plan.items.map((i) => i.title)).toEqual(["Improve b", "Improve a"]);
    expect(plan.items[0].detail).toMatch(/^Scored 2\.50 out of 5\./);
  });

  it("can be empty when everything is on target and there are no comments", () => {
    expect(draftPlan([comp("A", 4.5, 4)], [theme(OTHER, 2)], new Map())).toEqual({ items: [] });
  });
});

describe("validatePlan", () => {
  it("keeps only known fields, trimmed and cut to length", () => {
    const check = validatePlan({
      items: [{ title: "  Fix it ", detail: "x".repeat(LIMITS.detail + 50), owner: " Sam ", due: "", hack: "<script>" }],
    });
    expect(check).toEqual({ ok: true, plan: { items: [{ title: "Fix it", detail: "x".repeat(LIMITS.detail), owner: "Sam" }] } });
  });

  it("refuses missing titles, too many items and bad input", () => {
    expect(validatePlan({ items: [{ title: "Ok" }, { title: "  " }] })).toEqual({ ok: false, error: "Priority 2 needs a title." });
    expect(validatePlan({ items: Array.from({ length: MAX_ITEMS + 1 }, () => ({ title: "x" })) }).ok).toBe(false);
    expect(validatePlan(null).ok).toBe(false);
    expect(validatePlan({ items: ["x"] }).ok).toBe(false);
  });

  it("keeps an action's id, but not a repeated or odd one", () => {
    const check = validatePlan({ items: [{ id: "a0", title: "A" }, { id: "a0", title: "B" }, { id: "<b>", title: "C" }] });
    expect(check).toEqual({ ok: true, plan: { items: [{ id: "a0", title: "A" }, { title: "B" }, { title: "C" }] } });
  });

  it("accepts an empty plan", () => {
    expect(validatePlan({ items: [] })).toEqual({ ok: true, plan: { items: [] } });
  });
});
