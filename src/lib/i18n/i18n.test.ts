import { describe, expect, it } from "vitest";
import { fill } from "./fill";
import { LANGUAGE_CODES, LANGUAGES, matchLanguage, toLanguage } from "./languages";
import { ONGOING_LINK_DAYS } from "@/lib/survey/ongoing";
import { RESPONDENT_WORDS, wordsFor } from "./respondent";
import { en } from "./respondent/en";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("respondent words", () => {
  it.each(LANGUAGE_CODES)("%s has every sentence, with the same details to fill in as English", (code) => {
    const words = RESPONDENT_WORDS[code];
    expect(Object.keys(words).sort()).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(words[key].trim(), key).not.toBe("");
      expect(placeholders(words[key]), `${code}.${key}`).toEqual(placeholders(en[key]));
    }
  });

  it.each(LANGUAGE_CODES)("%s keeps the promise of 5 people wherever English makes it", (code) => {
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      if (/\b5\b/.test(en[key])) expect(RESPONDENT_WORDS[code][key], `${code}.${key}`).toMatch(/5/);
    }
  });

  it.each(LANGUAGE_CODES)("%s says how a survey that stays open works, in place of the usual promises", (code) => {
    const usual = RESPONDENT_WORDS[code];
    const ongoing = wordsFor(code, { ongoing: true });
    expect(wordsFor(code, {})).toBe(usual);
    for (const key of ["promise", "noticeCollect", "noticeWho", "noticeEmail"] as const) expect(ongoing[key], key).not.toBe(usual[key]);
    expect(ongoing.noticeEmail).toContain(String(ONGOING_LINK_DAYS));
    expect(ongoing.submit).toBe(usual.submit);
    expect(wordsFor(code, { repeats: true }).noticeEmail).toBe(`${usual.noticeEmail} ${usual.repeatingEmail}`);
  });

  it("gives five different answers to choose from in each language", () => {
    for (const code of LANGUAGE_CODES) {
      const w = RESPONDENT_WORDS[code];
      expect(new Set([w.scale1, w.scale2, w.scale3, w.scale4, w.scale5, w.dontKnow]).size, code).toBe(6);
    }
  });

  it('names the "Don\'t know" choice in a 360 exactly as the button does', () => {
    for (const code of LANGUAGE_CODES) {
      const w = RESPONDENT_WORDS[code];
      expect(w.feedbackInstructions, code).toContain(w.dontKnow);
    }
  });

  it("marks only Arabic as right to left, and only English as checked by a person", () => {
    expect(LANGUAGE_CODES.filter((c) => LANGUAGES[c].dir === "rtl")).toEqual(["ar"]);
    expect(LANGUAGE_CODES.filter((c) => LANGUAGES[c].reviewed)).toEqual(["en"]);
  });
});

describe("fill", () => {
  it("fills once, so a survey called {org} can't pull in something else", () => {
    expect(fill("{org}: {title}", { org: "{title}", title: "Pulse $&" })).toBe("{title}: Pulse $&");
    expect(fill("{constructor}", {})).toBe("{constructor}");
  });
});

describe("matchLanguage", () => {
  const all = LANGUAGE_CODES;
  it("follows the browser's order of preference", () => {
    expect(matchLanguage("es-MX,es;q=0.9,en;q=0.8", all)).toBe("es");
    expect(matchLanguage("en;q=0.5, fr;q=0.9", all)).toBe("fr");
    expect(matchLanguage("pt-PT", all)).toBe("pt-BR");
    expect(matchLanguage("zh-CN,zh;q=0.9", all)).toBe("zh-Hans");
  });
  it("offers only what the survey has, and nothing for a language it lacks", () => {
    expect(matchLanguage("es,fr;q=0.5", ["en", "fr"])).toBe("fr");
    expect(matchLanguage("ja", all)).toBeNull();
    expect(matchLanguage("fr;q=0", all)).toBeNull();
    expect(matchLanguage(null, all)).toBeNull();
    expect(matchLanguage("*", all)).toBeNull();
  });
  it("doesn't give Simplified Chinese to someone who asked for Traditional", () => {
    expect(matchLanguage("zh-TW,en;q=0.5", all)).toBe("en");
  });
  it("falls back to English for unknown stored codes", () => {
    expect(toLanguage("xx")).toBe("en");
    expect(toLanguage("ar")).toBe("ar");
  });
});
