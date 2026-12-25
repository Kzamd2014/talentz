import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { response } from "@/db/schema";
import { planNotice, surveyNotice, validatePrivacySettings } from "./notice";

describe("surveyNotice", () => {
  it("says what is collected, that answers are anonymous, the floor of 5, and who to ask", () => {
    const text = JSON.stringify(surveyNotice("Acme", { contact: null, policyUrl: null }));
    expect(text).toContain("stored without your name or email address");
    expect(text).toContain("progress is saved with your private link");
    expect(text).toContain("The time is not recorded");
    expect(text).toContain("Acme sees only combined results");
    expect(text).toContain("at least 5 people");
    expect(text).toContain("ask the person who sent it to you");
    expect(JSON.stringify(surveyNotice("Acme", { contact: "privacy@acme.test", policyUrl: null }))).toContain("contact privacy@acme.test");
  });

  it("mentions the AI service only when the organization has one set up", () => {
    expect(JSON.stringify(surveyNotice("Acme", { contact: null, policyUrl: null }))).not.toContain("AI");
    expect(JSON.stringify(surveyNotice("Acme", { contact: null, policyUrl: null }, { ai: true }))).toContain("Acme uses an AI service it chose");
  });

  it("stays true of the database: a sent response has no time, invite or email", () => {
    const columns = getTableConfig(response).columns.map((c) => ({ name: c.name, type: c.getSQLType() }));
    expect(columns.map((c) => c.name).sort()).toEqual(["assessment_id", "group_tag", "id", "submitted_on"]);
    expect(columns.find((c) => c.name === "submitted_on")?.type).toBe("date");
  });

  it("uses plain words, not HR or legal jargon", () => {
    const text = JSON.stringify(surveyNotice("Acme", { contact: null, policyUrl: null })).toLowerCase();
    for (const word of ["data subject", "controller", "processing", "pursuant", "stakeholder", "engagement", "respondent", "aggregate"]) {
      expect(text).not.toContain(word);
    }
  });
});

describe("surveyNotice for a 360", () => {
  it("doesn't say comments are shown word for word", () => {
    const text = (feedback: boolean) => JSON.stringify(surveyNotice("Acme", { contact: null, policyUrl: null }, { feedback, ai: true }));
    expect(text(false)).toContain("word for word");
    expect(text(true)).not.toContain("word for word");
    // Comments in a 360 are never sent to an AI, so it doesn't say so.
    expect(text(false)).toContain("AI service");
    expect(text(true)).not.toContain("AI service");
  });
});

describe("validatePrivacySettings", () => {
  it("tidies and accepts a contact and an https link, or neither", () => {
    expect(validatePrivacySettings({ contact: "  Jo   in HR ", policyUrl: " https://acme.test/privacy " })).toEqual({
      ok: true,
      settings: { contact: "Jo in HR", policyUrl: "https://acme.test/privacy" },
    });
    expect(validatePrivacySettings({ contact: "", policyUrl: "" })).toEqual({ ok: true, settings: { contact: null, policyUrl: null } });
  });

  it("refuses links that aren't https, and long contacts", () => {
    for (const policyUrl of ["http://acme.test", "javascript:alert(1)", "acme.test/privacy", `https://acme.test/${"x".repeat(500)}`]) {
      expect(validatePrivacySettings({ policyUrl })).toMatchObject({ ok: false, errors: { policyUrl: expect.stringContaining("https://") } });
    }
    expect(validatePrivacySettings({ contact: "x".repeat(201) })).toMatchObject({ ok: false, errors: { contact: expect.any(String) } });
  });
});

describe("planNotice", () => {
  it("says the plan is named, who sees it, that sharing is the person's choice, and how long it is kept", () => {
    const text = JSON.stringify(planNotice("Acme", { contact: "hr@acme.test", policyUrl: null }, { planMonths: 12 }));
    expect(text).toMatch(/not anonymous/);
    expect(text).toMatch(/never linked/);
    expect(text).toMatch(/only if you turn on sharing on your plan page/);
    expect(text).toMatch(/deleted 12 months after it is closed/);
    expect(text).toContain("hr@acme.test");
    expect(JSON.stringify(planNotice("Acme", { contact: null, policyUrl: null }, { planMonths: 1 }))).toMatch(/1 month after/);
    expect(JSON.stringify(planNotice("Acme", { contact: null, policyUrl: null }, { planMonths: 1 }))).not.toMatch(/talent review/);
    expect(JSON.stringify(planNotice("Acme", { contact: null, policyUrl: null }, { planMonths: 1, sharesPlacement: true }))).toMatch(/last finished talent review/);
  });
});

describe("plan notice and fairness fields", () => {
  it("says which fairness fields exist, never a value, only when there are some", () => {
    const settings = { contact: null, policyUrl: null };
    const none = planNotice("Acme", settings, { planMonths: 12 });
    expect(none.some((s) => s.heading === "Fairness checks")).toBe(false);
    const some = planNotice("Acme", settings, { planMonths: 12, fairnessFields: ["Gender", "Age band"] });
    const section = some.find((s) => s.heading === "Fairness checks");
    expect(section?.paragraphs.join(" ")).toMatch(/record your gender and age band on its people list/);
    expect(section?.paragraphs.join(" ")).toMatch(/manager never sees them/);
  });
});
