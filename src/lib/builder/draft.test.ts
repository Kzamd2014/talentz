import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { validateDraft } from "./draft";

const valid = () => ({
  name: "  Ops   team pulse ",
  competencies: [
    {
      id: randomUUID(),
      name: "Clarity",
      description: "",
      targetLevel: 4,
      items: [{ id: randomUUID(), text: "My priorities are clear.", allowDontKnow: false }],
    },
  ],
  commentQuestions: [{ id: randomUUID(), text: "Anything else?" }],
});

describe("validateDraft", () => {
  it("accepts a valid draft and tidies spaces", () => {
    const result = validateDraft(valid());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.draft.name).toBe("Ops team pulse");
      expect(result.draft.competencies[0].items[0].allowDontKnow).toBe(false);
    }
  });

  it("turns Don't know on unless it is switched off", () => {
    const d = valid();
    delete (d.competencies[0].items[0] as { allowDontKnow?: boolean }).allowDontKnow;
    const result = validateDraft(d);
    expect(result.ok && result.draft.competencies[0].items[0].allowDontKnow).toBe(true);
  });

  it("allows targets from 1 to 5 in half steps, or none", () => {
    for (const t of [1, 2.5, 5, null]) {
      const d = valid();
      d.competencies[0].targetLevel = t as number;
      expect(validateDraft(d).ok).toBe(true);
    }
    for (const t of [0, 5.5, 3.3, "high"]) {
      const d = valid();
      d.competencies[0].targetLevel = t as number;
      expect(validateDraft(d).ok).toBe(false);
    }
  });

  it("explains what is missing in plain words", () => {
    const d = valid();
    d.name = " ";
    d.competencies[0].name = "";
    d.competencies[0].items = [];
    d.commentQuestions[0].text = "";
    const result = validateDraft(d);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toContain("Give the assessment a name.");
      expect(result.errors).toContain("Section 1 needs a name.");
      expect(result.errors).toContain('Add at least one statement to "Section 1".');
      expect(result.errors).toContain("Open question 1 is empty.");
    }
  });

  it("needs at least one section or open question", () => {
    const result = validateDraft({ name: "Empty", competencies: [], commentQuestions: [] });
    expect(result.ok).toBe(false);
  });

  it("rejects malformed input and duplicate or invalid ids", () => {
    expect(validateDraft(null).ok).toBe(false);
    expect(validateDraft("x").ok).toBe(false);
    const d = valid();
    d.commentQuestions[0].id = d.competencies[0].id;
    expect(validateDraft(d).ok).toBe(false);
    const e = valid();
    (e.competencies[0] as { id: string }).id = "not-a-uuid";
    expect(validateDraft(e).ok).toBe(false);
  });
});
