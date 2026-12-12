import { describe, expect, it } from "vitest";
import { sampleAssessment, sampleRespondents } from "./sample-data";

describe("sample data", () => {
  it("has enough responses to pass the anonymity floor of 5", () => {
    expect(sampleRespondents.filter((p) => p.responded).length).toBeGreaterThanOrEqual(5);
  });

  it("includes a group below the floor, to show results being withheld", () => {
    const counts = new Map<string, number>();
    for (const p of sampleRespondents.filter((r) => r.responded)) {
      counts.set(p.group, (counts.get(p.group) ?? 0) + 1);
    }
    expect([...counts.values()].some((n) => n < 5)).toBe(true);
  });

  it("uses targets on the 1-5 scale", () => {
    for (const theme of sampleAssessment.themes) {
      expect(theme.targetLevel).toBeGreaterThanOrEqual(1);
      expect(theme.targetLevel).toBeLessThanOrEqual(5);
    }
  });
});
