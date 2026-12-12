import { describe, expect, it } from "vitest";
import { bundledTemplates } from "./index";

describe("bundled templates", () => {
  it("have unique keys", () => {
    const keys = bundledTemplates.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  for (const t of bundledTemplates) {
    describe(t.name, () => {
      it("are licensed CC BY 4.0", () => {
        expect(t.license).toMatch(/CC BY 4\.0/);
      });

      it("have targets on the 1-5 scale and at least one statement per section", () => {
        for (const c of t.content.competencies) {
          expect(c.items.length).toBeGreaterThan(0);
          if (c.targetLevel !== undefined) {
            expect(c.targetLevel).toBeGreaterThanOrEqual(1);
            expect(c.targetLevel).toBeLessThanOrEqual(5);
          }
        }
      });
    });
  }

  it("the engagement pulse has 12 statements and 2 open questions", () => {
    const pulse = bundledTemplates.find((t) => t.key === "engagement-pulse")!;
    const statements = pulse.content.competencies.flatMap((c) => c.items);
    expect(statements).toHaveLength(12);
    expect(pulse.content.commentQuestions).toHaveLength(2);
  });

  it("the leadership set has 6 competencies of 4 statements each", () => {
    const set = bundledTemplates.find((t) => t.key === "leadership-competencies")!;
    expect(set.content.competencies).toHaveLength(6);
    for (const c of set.content.competencies) expect(c.items).toHaveLength(4);
  });
});
