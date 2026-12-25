import { describe, expect, it } from "vitest";
import { draftPlan } from "./draft";
import { detailForLeaders } from "./leaders";

const drafted = (count: number) => draftPlan([], [{ name: "Workload", count, keywords: [], examples: [] }], new Map()).items[0].detail!;

describe("action details for leaders", () => {
  it("hides a comment count under 5 in a drafted action", () => {
    for (const count of [1, 4]) {
      expect(drafted(count)).toMatch(/^\d comments? mentions? this\./);
      expect(detailForLeaders(drafted(count))).toBe("Fewer than 5 comments mention this. Share what you heard with the team and agree what to change.");
    }
  });
  it("keeps a count of 5 or more, and everything else", () => {
    expect(detailForLeaders(drafted(5))).toBe(drafted(5));
    expect(detailForLeaders("Hold 2 huddles a week")).toBe("Hold 2 huddles a week");
  });
});
