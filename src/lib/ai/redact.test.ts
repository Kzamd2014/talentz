import { describe, expect, it } from "vitest";
import { namesFromEmails, redact, redactor } from "./redact";

describe("redact", () => {
  it("removes contact details and mentions", () => {
    expect(redact("Email me at sam.lee@acme.com or call +1 (555) 123-4567, see https://x.io/a and ask @priya"))
      .toBe("Email me at [email] or call [phone], see [link] and ask [name]");
  });

  it("removes capitalized words that don't start a sentence", () => {
    expect(redact("My manager Sarah never listens. Tom's team is great, unlike Ann's")).toBe(
      "My manager [name] never listens. Tom's team is great, unlike [name]'s",
    );
  });

  it("removes both words of a full name", () => {
    expect(redact("Ask about Jordan Lee today")).toBe("Ask about [name] [name] today");
    expect(redact("about Mary Jane Watson today")).toBe("about [name] [name] [name] today");
  });

  it("keeps sentence starts, common words and acronyms", () => {
    expect(redact("On Monday I asked HR and IT. They said OK")).toBe("On Monday I asked HR and IT. They said OK");
  });

  it("removes known names from invite emails in any case", () => {
    const names = namesFromEmails(["tom.baker@acme.com", "al@acme.com", "x_y-zed@acme.com"]);
    expect(names).toEqual(["tom", "baker", "zed"]);
    expect(redact("Tom is fine. talk to baker about it", names)).toBe("[name] is fine. talk to [name] about it");
  });

  it("removes names from invite emails that people type with their accents", () => {
    const hide = redactor(namesFromEmails(["jose.garcia@acme.com", "lukasz.wojcik@acme.com", "zoe.mueller@acme.com"]));
    expect(hide("creo que garcía no escucha")).toBe("creo que [name] no escucha");
    expect(hide("Łukasz i Wójcik, dziękuję")).toBe("[name] i [name], dziękuję");
    expect(hide("Zoë ist gut, müller auch")).toBe("[name] ist gut, [name] auch");
  });

  it("reads accented email addresses as whole names", () => {
    expect(namesFromEmails(["zoë.müller@acme.com"])).toEqual(["zoë", "müller"]);
    expect(redact("Write to zoë.müller@acme.com")).toBe("Write to [email]");
  });

  it("removes capitalized words that don't start a sentence, in any alphabet", () => {
    expect(redact("our boss Émilie is unfair")).toBe("our boss [name] is unfair");
    expect(redact("наш начальник Дмитрий не слушает")).toBe("наш начальник [name] не слушает");
    expect(redact("ask Siobhán O'Brien or Jean-Pierre McDonald")).toBe("ask [name] [name] or [name] [name]");
    expect(redact("je travaille avec l'équipe d'Émilie")).toBe("je travaille avec l'équipe [name]");
  });

  it("removes capitalized words in brackets, quotes and lists of names", () => {
    expect(redact("my manager (Sarah) never listens")).toBe("my manager ([name]) never listens");
    expect(redact("we lost Tom/Sarah this year")).toBe("we lost [name]/[name] this year");
  });

  it("keeps the start of a sentence in any language", () => {
    expect(redact("No sé. ¿Por qué cambiar? ¡Gracias! “Trop de réunions.” Merci")).toBe("No sé. ¿Por qué cambiar? ¡Gracias! “Trop de réunions.” Merci");
  });

  it("removes listed people's names as they are written, in any script", () => {
    const hide = redactor([], ["王伟", "محمد علي", "Will Grace"]);
    expect(hide("我觉得王伟不听")).toBe("我觉得[name]不听");
    expect(hide("أعتقد أن محمد لا يستمع")).toBe("أعتقد أن [name] لا يستمع");
    expect(hide("Grace helps. It will be fine, by the grace of will grace")).toBe("[name] helps. It will be fine, by the grace of [name]");
  });

  it("finds a name disguised by invisible characters", () => {
    expect(redactor(["sarah"])("sa\u200brah is late")).toBe("[name] is late");
  });

  it("finds a name joined to the next word by an invisible character", () => {
    const hide = redactor(["sarah"]);
    expect(hide("ask\u00adsarah and hello\u200bsarah")).not.toMatch(/sarah/i);
    expect(hide("sarah™ said")).toBe("[name] TM said");
  });

  it("removes a known name in square brackets, but leaves its own markers", () => {
    expect(redact("the problem is [sarah], see sarah@acme.com", ["sarah"])).toBe("the problem is [[name]], see [email]");
  });

  it("removes an invited person's name even when it is also a role", () => {
    expect(redact("nobody trusts head", namesFromEmails(["sarah.head@acme.com"]))).toBe("nobody trusts [name]");
  });

  it("doesn't take a pause for the end of a sentence", () => {
    expect(redact("I asked my boss… Sarah never listens")).toBe("I asked my boss... [name] never listens");
  });

  it("is quick with thousands of names and hundreds of comments", () => {
    const letters = "abcdefghijklmnopqrstuvwxyz";
    const names = Array.from({ length: 10_000 }, (_, i) => `person${letters[i % 26]}${letters[Math.floor(i / 26) % 26]}${letters[Math.floor(i / 676) % 26]}`);
    const start = performance.now();
    const hide = redactor(names, names);
    for (let i = 0; i < 500; i++) hide("We need more time to plan the work and fewer meetings each week. ".repeat(5));
    expect(performance.now() - start).toBeLessThan(5_000);
  });
});
