import { describe, expect, it } from "vitest";
import { nextStepPrompt, summaryPrompt } from "@/lib/ai/write";
import { bundledSummary, summaryInput } from "./summary";
import type { FeedbackReport } from "./report";

const row = (name: string, all: number | null, self: number | null, target: number | null) => ({
  competencyId: name,
  name,
  all,
  self,
  target,
  gap: all === null || target === null ? null : target - all,
  groups: [3.333],
});

const report: FeedbackReport = {
  groups: ["Peers"],
  rows: [row("Listening to Kim", 4.26, 3, 4), row("Delegating", 2.44, 4.1, 4)],
  strengths: [row("Listening to Kim", 4.26, 3, 4)],
  gaps: [row("Delegating", 2.44, 4.1, 4)],
  blindSpots: [{ row: row("Delegating", 2.44, 4.1, 4), direction: "higher" }],
};

describe("360 summary input", () => {
  it("carries rounded all-rater figures, own rating and target, never group averages, and hides names", () => {
    const input = summaryInput(report, [{ name: "Kim's clear priorities", count: 6 }], (s) => s.replace(/Kim/g, "[name]"));
    expect(input.competencies).toEqual([
      { name: "Listening to [name]", raters: 4.3, self: 3, target: 4 },
      { name: "Delegating", raters: 2.4, self: 4.1, target: 4 },
    ]);
    expect(input.themes).toEqual([{ name: "[name]'s clear priorities", count: 6 }]);
    const prompt = summaryPrompt(input);
    expect(prompt).not.toMatch(/Kim|Peers|3\.333/);
    expect(prompt).toContain("Delegating: 2.4 / 4.1 / 4");
  });

  it("writes Talentz's own summary with no AI", () => {
    const text = bundledSummary(summaryInput(report, [{ name: "Clear priorities", count: 6 }])).join(" ");
    expect(text).toContain("Raters rated Listening to Kim highest.");
    expect(text).toContain("The biggest gaps against the target level are in Delegating.");
    expect(text).toContain("They rated themselves higher than raters did on Delegating");
    expect(text).toContain("Common themes in the comments: clear priorities.");
    expect(bundledSummary(summaryInput({ ...report, strengths: [], gaps: [], blindSpots: [] }, []))[0]).toMatch(/No competency stood out/);
  });

  it("sends only the next-step sentence for a 9-box step", () => {
    expect(nextStepPrompt("  Plan a stretch   assignment. ")).toBe("Next step: Plan a stretch assignment.");
  });
});
