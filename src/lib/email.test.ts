import { describe, expect, it } from "vitest";
import { planLinkEmail, signInEmail, surveyEmail } from "./email";

describe("signInEmail", () => {
  const url = "http://localhost:3000/api/auth/magic-link/verify?token=abc&callbackURL=%2Fdashboard";

  it("includes the link and how long it lasts, in plain text and HTML", () => {
    const email = signInEmail("kim@example.com", url, 15);
    expect(email.to).toBe("kim@example.com");
    expect(email.text).toContain(url);
    expect(email.text).toContain("15 minutes");
    expect(email.html).toContain(url.replace(/&/g, "&amp;"));
  });

  it("escapes the link in HTML", () => {
    const email = signInEmail("kim@example.com", 'http://x/"><script>', 15);
    expect(email.html).not.toContain("<script>");
  });
});

describe("surveyEmail", () => {
  const base = {
    to: "kim@example.com",
    url: "http://localhost:3000/s/abc",
    orgName: "Acme <Health>",
    assessmentName: "Team pulse",
    closeAt: new Date("2027-03-05T23:59:00Z"),
  };

  it("contains the private link, the close date and the privacy promise", () => {
    const email = surveyEmail({ ...base, reminder: false });
    expect(email.subject).toBe("Acme <Health> would like your views");
    expect(email.text).toContain(base.url);
    expect(email.text).toContain("Friday, March 5");
    const chicago = surveyEmail({ ...base, reminder: false, closeAt: new Date("2027-03-06T05:59:00Z"), timeZone: "America/Chicago" });
    expect(chicago.text).toContain("Friday, March 5");
    expect(email.text).toContain("at least 5 people");
    expect(email.html).toContain("Acme &lt;Health&gt;");
    expect(email.html).not.toContain("<Health>");
  });

  it("says when it is a reminder", () => {
    const email = surveyEmail({ ...base, closeAt: null, reminder: true });
    expect(email.subject).toMatch(/^Reminder:/);
    expect(email.text).toContain("replaces any earlier link");
    expect(email.text).not.toContain("closes on");
  });
});

describe("planLinkEmail", () => {
  it("contains the link, says the plan is not anonymous, and escapes HTML", () => {
    const mail = planLinkEmail({ to: "kim@a.test", url: "https://t.example/p/abc?x=1&y=2", orgName: "A <Co>", name: "Kim" });
    expect(mail.subject).toBe("Your development plan at A <Co>");
    expect(mail.text).toContain("https://t.example/p/abc?x=1&y=2");
    expect(mail.text).toMatch(/not anonymous/);
    expect(mail.html).toContain("A &lt;Co&gt;");
    expect(mail.html).toContain("x=1&amp;y=2");
  });
});
