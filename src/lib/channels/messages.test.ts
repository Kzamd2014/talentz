import { describe, expect, it } from "vitest";
import { newCode } from "@/lib/invites/code";
import { newToken } from "@/lib/invites/token";
import { assertSafeForChannel, practitionerNotice, safeName, teamMessage } from "./messages";

const closeAt = new Date("2027-03-12T23:00:00Z");

describe("channel messages", () => {
  it("say what is open and until when, and how to answer, without a link, code, name or figure", () => {
    for (const kind of ["opening", "reminder", "closing-soon"] as const) {
      const text = teamMessage(kind, { orgName: "Acme", surveyName: "Spring pulse", closeAt, timeZone: "Europe/London" });
      expect(text).toContain("Spring pulse");
      expect(text).toContain("Friday, March 12");
      expect(text).toMatch(/link in your email, or the code on your card/);
      expect(() => assertSafeForChannel(text)).not.toThrow();
      expect(text.replace("at least 5 people", "").replace(/March \d+/, "")).not.toMatch(/https?:|@|\d/);
    }
    expect(teamMessage("opening", { orgName: "Acme", surveyName: "Pulse", closeAt: null })).not.toContain("open until");
    // The date follows the time zone it's read in.
    expect(teamMessage("reminder", { orgName: "Acme", surveyName: "Pulse", closeAt, timeZone: "Pacific/Auckland" })).toContain("Saturday, March 13");
  });

  it("take links, emails, codes and tokens out of a survey's own name", () => {
    const code = newCode();
    const name = `Pulse for sam@acme.test see https://evil.test/x and www.evil.test, code ${code} abc23defg4 ${newToken()}`;
    const safe = safeName(name);
    expect(safe).toBe("Pulse for see and code");
    const text = teamMessage("opening", { orgName: "Acme", surveyName: name, closeAt: null });
    expect(() => assertSafeForChannel(text)).not.toThrow();
    expect(safeName("https://only.a.link")).toBe("a survey");
    expect(safeName("Pulse at survey.acme.ai/s/abc")).toBe("Pulse at");
    expect(safeName("Pulse ABCDE-FGHJK")).toBe("Pulse");
    // Ordinary words that happen to use only code letters stay.
    expect(safeName("Engagement survey")).toBe("Engagement survey");
  });

  it("refuse to post anything with a link, email, code or token in it", () => {
    for (const bad of ["see https://x.test", "mail jo@acme.test", `code ${newCode()}`, `link ${newToken()}`, "go to talentz.app/s/x"]) {
      expect(() => assertSafeForChannel(bad)).toThrow();
    }
  });

  it("tell practitioners about a close or check-ins without figures or names", () => {
    expect(practitionerNotice("closed", { surveyName: "Spring pulse", resultsReady: true })).toBe('"Spring pulse" has closed and its results are ready in Talentz.');
    expect(practitionerNotice("closed", { surveyName: "Spring pulse", resultsReady: false })).toBe('"Spring pulse" has closed. It had too few responses for results.');
    expect(practitionerNotice("check-ins")).toBe("Development plan check-ins are due in the next week. See Plans in Talentz.");
  });
});
