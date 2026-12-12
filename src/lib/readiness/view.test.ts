import { describe, expect, it } from "vitest";
import type { Results } from "@/lib/data/results";
import type { CompetencyScore, Scores } from "@/lib/scoring/score";
import { LEVEL_WORDS, readinessLevel, readinessView } from "./view";

type Ready = Extract<Results, { state: "ready" }>;

const comp = (name: string, mean: number | null, target: number | null = 3.5, items = 1): CompetencyScore => ({
  competencyId: name,
  name,
  target,
  mean,
  gap: null,
  rated: 5,
  dontKnow: 0,
  distribution: [0, 0, 0, 0, 0],
  items: Array.from({ length: items }, (_, n) => ({ itemId: `${name}-${n}` }) as unknown as CompetencyScore["items"][number]),
});

const scores = (overall: number | null, comps: CompetencyScore[]): Scores => ({
  responses: 5,
  overall: { mean: overall, rated: 5, dontKnow: 0, distribution: [0, 0, 0, 0, 0] },
  competencies: comps,
});

const results = (over: Partial<Ready>): Ready => ({
  state: "ready",
  name: "Readiness",
  sectionLabel: "theme",
  responses: 12,
  scores: scores(3.4, [comp("Why", 3.8), comp("Belief", 2.6), comp("Capacity", null), comp("Empty", 4, 4, 0), comp("Ability", 4.2)]),
  comments: [],
  themes: [],
  groups: [],
  items: [],
  ...over,
});

describe("readinessLevel", () => {
  it("reads scores in plain bands", () => {
    expect(readinessLevel(4)).toBe("ready");
    expect(readinessLevel(4.6)).toBe("ready");
    expect(readinessLevel(3.99)).toBe("getting-there");
    expect(readinessLevel(3)).toBe("getting-there");
    expect(readinessLevel(2.99)).toBe("not-ready");
    expect(readinessLevel(null)).toBeNull();
    expect(LEVEL_WORDS["not-ready"]).toBe("Not ready yet");
  });
});

describe("readinessView", () => {
  it("lists areas lowest first, unscored last, and skips sections with no questions", () => {
    const view = readinessView(results({}));
    expect(view.overall).toBe(3.4);
    expect(view.responses).toBe(12);
    expect(view.dimensions.map((d) => d.name)).toEqual(["Belief", "Why", "Ability", "Capacity"]);
    expect(view.heatmap.dimensions).toEqual(["Why", "Belief", "Capacity", "Ability"]);
  });

  it("carries withheld groups through with no figures", () => {
    const view = readinessView(
      results({
        groups: [
          { name: "Sales", shown: true, scores: scores(3, [comp("Why", 3.1), comp("Ability", 4.4)]) },
          { name: "Finance", shown: false },
        ],
      }),
    );
    expect(view.heatmap.rows).toEqual([
      { group: "Sales", shown: true, scores: [3.1, null, null, 4.4] },
      { group: "Finance", shown: false },
    ]);
    expect(JSON.stringify(view.heatmap.rows[1])).not.toMatch(/score/);
  });
});
