import { describe, expect, it } from "vitest";
import { PUBLISHED_RESULTS_LIMITS } from "@/lib/report/limits";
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

  it.each(["new-joiner", "leaver"])("the %s survey has 4 themes of 3 statements, each with suggested actions, and 2 open questions", (key) => {
    const survey = bundledTemplates.find((t) => t.key === key)!;
    expect(survey.content.competencies.map((c) => c.items.length)).toEqual([3, 3, 3, 3]);
    for (const c of survey.content.competencies) expect(c.suggestions?.length).toBeGreaterThan(0);
    expect(survey.content.commentQuestions).toHaveLength(2);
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

describe("the leadership 360 set", () => {
  const set = bundledTemplates.find((t) => t.key === "leadership-360")!;
  it("is for 360 feedback, with the leadership set's six competencies of 4 statements, each naming the person", () => {
    expect(set.content.audience).toBe("360");
    expect(set.content.competencies.map((c) => c.items.length)).toEqual([4, 4, 4, 4, 4, 4]);
    for (const c of set.content.competencies) for (const i of c.items) expect(i.text).toContain("{name}");
    expect(set.content.commentQuestions.every((q) => q.includes("{name}"))).toBe(true);
  });
});

describe("the published readiness questions", () => {
  const set = bundledTemplates.find((t) => t.key === "readiness-published")!;
  it("keep the published wording exactly: 10 ORIC, 4 AIM and 4 IAM statements", () => {
    // Evidence belongs to the exact words. Change these only if the published source is corrected.
    expect(set.content.competencies.map((c) => c.items.map((i) => i.text))).toEqual([
      [
        "People who work here are committed to implementing this change.",
        "People who work here are determined to implement this change.",
        "People who work here are motivated to implement this change.",
        "People who work here will do whatever it takes to implement this change.",
        "People who work here want to implement this change.",
      ],
      [
        "People who work here feel confident that they can manage the politics of implementing this change.",
        "People who work here feel confident that the organization can support people as they adjust to this change.",
        "People who work here feel confident that they can coordinate tasks so that implementation goes smoothly.",
        "People who work here feel confident that they can keep track of progress in implementing this change.",
        "People who work here feel confident that they can handle the challenges that might arise in implementing this change.",
      ],
      ["This change meets my approval.", "This change is appealing to me.", "I like this change.", "I welcome this change."],
      ["This change seems fitting.", "This change seems suitable.", "This change seems applicable.", "This change seems like a good match."],
    ]);
  });

  it("credit the authors and their licenses", () => {
    expect(set.license).toContain("Shea et al., 2014, CC BY 2.0");
    expect(set.license).toContain("Weiner et al., 2017, CC BY 4.0");
  });

  it("say that Talentz's answer labels differ, where the template is picked and where results show", () => {
    expect(set.description).toContain("Talentz uses its own answer labels");
    expect(PUBLISHED_RESULTS_LIMITS).toContain("Talentz uses different answer labels");
  });
});
