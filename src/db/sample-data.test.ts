import { describe, expect, it } from "vitest";
import { bundledTemplates } from "@/templates";
import { sampleComments, sampleRespondents, sampleTemplateKey, typicalScores } from "./sample-data";

const template = bundledTemplates.find((t) => t.key === sampleTemplateKey)!;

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

  it("matches the template it is built from", () => {
    expect(template).toBeDefined();
    for (const c of template.content.competencies) {
      expect(typicalScores[c.name]).toBeGreaterThanOrEqual(1);
    }
    expect(sampleComments).toHaveLength(template.content.commentQuestions.length);
  });
});
