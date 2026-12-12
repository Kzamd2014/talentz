import { describe, expect, it } from "vitest";
import type { CompetencyScore } from "@/lib/scoring/score";
import { reportSummary } from "./summary";

const comp = (name: string, mean: number, target: number | null): CompetencyScore => ({
  competencyId: name,
  name,
  target,
  mean,
  gap: target === null ? null : Math.round((target - mean) * 100) / 100,
  rated: 5,
  dontKnow: 0,
  distribution: [0, 0, 0, 0, 0],
  items: [],
});

const text = (parts: { text: string }[]) => parts.map((p) => p.text).join("");

describe("reportSummary", () => {
  it("names the responses, overall score, what met target and the largest gap", () => {
    const parts = reportSummary({
      responses: 23,
      overall: 3.62,
      label: "competency",
      competencies: [comp("Building trust", 4.16, 4), comp("Leading change", 3.13, 4), comp("Growth", 3.5, 4)],
    });
    expect(text(parts)).toBe(
      "23 people answered. The overall score is 3.62 out of 5. Building trust is at or above target. Leading change has the largest gap (0.87 below target).",
    );
    expect(parts.filter((p) => p.strong).map((p) => p.text)).toEqual([
      "23 people answered.",
      "Leading change has the largest gap",
    ]);
  });

  it("says how the overall score moved since the earlier round", () => {
    const up = reportSummary({ responses: 6, overall: 3.5, label: "theme", competencies: [], change: { by: 0.21, round: 1 } });
    expect(text(up)).toBe("6 people answered. The overall score is 3.50 out of 5, up 0.21 since round 1.");
    const down = reportSummary({ responses: 6, overall: 3.5, label: "theme", competencies: [], change: { by: -0.3, round: 2 } });
    expect(text(down)).toContain("down 0.30 since round 2");
    const same = reportSummary({ responses: 6, overall: 3.5, label: "theme", competencies: [], change: { by: 0, round: 1 } });
    expect(text(same)).toContain("the same as round 1");
  });

  it("handles every target met, and no targets at all", () => {
    const all = reportSummary({ responses: 5, overall: 4.5, label: "theme", competencies: [comp("A", 4.5, 4), comp("B", 4.2, 4)] });
    expect(text(all)).toContain("Every theme is at or above its target.");
    const none = reportSummary({ responses: 5, overall: 4.5, label: "theme", competencies: [comp("A", 4.5, null)] });
    expect(text(none)).toBe("5 people answered. The overall score is 4.50 out of 5.");
  });

  it("counts instead of listing when many met target", () => {
    const parts = reportSummary({
      responses: 9,
      overall: 4,
      label: "competency",
      competencies: [comp("A", 4.5, 4), comp("B", 4.2, 4), comp("C", 4.1, 4), comp("D", 3, 4)],
    });
    expect(text(parts)).toContain("3 of 4 are at or above target. D has the largest gap (1.00 below target).");
  });
});
