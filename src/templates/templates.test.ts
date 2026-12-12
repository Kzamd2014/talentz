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

  it("the change readiness check has Kelly's 19 statements in 5 themes and 2 open questions", () => {
    const readiness = bundledTemplates.find((t) => t.key === "change-readiness")!;
    expect(readiness.content.competencies.map((c) => [c.name, c.items.length, c.targetLevel])).toEqual([
      ["Understanding why", 4, 4],
      ["Belief in the change", 4, 4],
      ["Ability and support", 4, 4],
      ["Leadership backing", 4, 4],
      ["Capacity", 3, 3.5],
    ]);
    const statements = readiness.content.competencies.flatMap((c) => c.items.map((i) => i.text));
    expect(statements[0]).toBe("I understand why this change is happening.");
    expect(statements[18]).toBe("My team has the people and tools it needs to make this change work.");
    expect(readiness.content.commentQuestions).toEqual([
      "What would help you most to make this change work?",
      "What worries you about this change, if anything?",
    ]);
  });
});
