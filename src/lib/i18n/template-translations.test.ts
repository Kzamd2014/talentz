import { describe, expect, it } from "vitest";
import { bundledTemplates } from "@/templates";
import { LANGUAGE_CODES } from "./languages";
import { startingTranslation, templateTranslation } from "./template-translations";
import { TRANSLATION_LIMITS, translationState } from "./translation";

const COVERED = ["engagement-pulse", "change-readiness", "new-joiner", "leaver"];
const OTHERS = LANGUAGE_CODES.filter((l) => l !== "en");
const textsOf = (key: string) => {
  const t = bundledTemplates.find((b) => b.key.startsWith(key));
  if (!t) throw new Error(key);
  return [...t.content.competencies.flatMap((c) => [c.name, ...c.items.map((i) => i.text)]), ...(t.content.extraQuestions ?? []).map((q) => q.text), ...(t.content.commentQuestions ?? [])];
};

describe("first translations of Talentz's own templates", () => {
  // Fails when a template's wording changes: update its row in template-translations.ts too.
  it.each(COVERED)("cover every line of %s in every language", (key) => {
    for (const text of textsOf(key)) {
      for (const language of OTHERS) {
        const translated = templateTranslation(text, language);
        expect(translated, `${language}: ${text}`).toBeTruthy();
        expect(translated, `${language}: ${text}`).not.toBe(text);
        expect(translated!.length).toBeLessThanOrEqual(TRANSLATION_LIMITS.section * 2);
      }
    }
  });

  it("are not offered for the published research questions, whose wording must stay", () => {
    for (const text of textsOf("readiness-published").filter((t) => t.includes(" "))) {
      if (!COVERED.some((k) => textsOf(k).includes(text))) expect(templateTranslation(text, "es"), text).toBeUndefined();
    }
  });

  it("start as AI's words that nobody can choose until they are reviewed, and skip edited lines and the title", () => {
    const sources = [
      { key: "title", kind: "title" as const, text: "Support" },
      { key: "i:1", kind: "statement" as const, text: "I feel I belong on this team." },
      { key: "i:2", kind: "statement" as const, text: "I feel I belong on this crew." },
    ];
    const content = startingTranslation(sources, "es");
    expect(content).toEqual({ "i:1": { from: "I feel I belong on this team.", text: "Siento que formo parte de este equipo.", ai: true } });
    expect(translationState(sources, content, null, false)).toMatchObject({ ready: false, ai: 1, missing: 2 });
  });
});
