import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { response } from "@/db/schema";
import { surveyNotice, validatePrivacySettings } from "./notice";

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
