import { describe, expect, it } from "vitest";
import { personCheckInEmail, planLinkEmail, practitionerCheckInEmail, signInEmail, surveyEmail } from "./email";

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

  it("is written in the survey's language, with its date and reading direction", () => {
    const es = surveyEmail({ ...base, reminder: false, language: "es" });
    expect(es.subject).toBe("Acme <Health> quiere conocer su opinión");
    expect(es.text).toContain("viernes, 5 de marzo");
    expect(es.text).toContain("al menos 5 personas");
    expect(es.text).not.toMatch(/Hello|Answer|closes/);
    expect(es.html).toContain('<html lang="es" dir="ltr">');
    const ar = surveyEmail({ ...base, reminder: true, language: "ar" });
    expect(ar.html).toContain('<html lang="ar" dir="rtl">');
    expect(ar.html).toContain("Acme &lt;Health&gt;");
    expect(ar.text).toContain(base.url);
  });
});

describe("a survey email in several languages", () => {
  const mail = surveyEmail({
    to: "a@example.com",
    url: "https://talentz.test/s/abc",
    orgName: "Acme",
    assessmentName: "Pulse",
    closeAt: null,
    reminder: false,
    also: [{ language: "ar", title: "استطلاع" }],
  });

  it("repeats itself in each language, with a link that opens in it", () => {
    expect(mail.text.startsWith("English · العربية")).toBe(true);
    expect(mail.text).toContain("https://talentz.test/s/abc#lang=en");
    expect(mail.text).toContain("https://talentz.test/s/abc#lang=ar");
    expect(mail.text).toContain("استطلاع");
    expect(mail.html).toContain('<div lang="ar" dir="rtl">');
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

describe("check-in reminder emails", () => {
  it("give the person the date and their new link, or point them to the link they have", () => {
    const withLink = personCheckInEmail({ to: "kim@a.test", name: "Kim", orgName: "A <Co>", dueOn: "2027-02-10", url: "https://t.example/p/abc" });
    expect(withLink.subject).toBe("Your plan check-in on February 10, 2027");
    expect(withLink.text).toContain("https://t.example/p/abc");
    expect(withLink.text).toMatch(/replaces the link/);
    expect(withLink.html).toContain("A &lt;Co&gt;");
    const without = personCheckInEmail({ to: "kim@a.test", name: "Kim", orgName: "A", dueOn: "2027-02-10", url: null });
    expect(without.text).not.toMatch(/https?:/);
    expect(without.text).toMatch(/link you were given/);
  });

  it("send the practitioner to the plan", () => {
    const mail = practitionerCheckInEmail({ to: "p@a.test", personName: "Kim <Lee>", planTitle: "Growth", dueOn: "2027-02-10", url: "https://t.example/dashboard/plans/1" });
    expect(mail.subject).toBe("Check-in due: Kim <Lee>, February 10, 2027");
    expect(mail.text).toContain("https://t.example/dashboard/plans/1");
    expect(mail.html).toContain("Kim &lt;Lee&gt;");
  });
});
