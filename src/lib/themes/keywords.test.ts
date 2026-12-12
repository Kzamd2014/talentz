import { describe, expect, it } from "vitest";
import { MAX_EXAMPLES, matchingStems, OTHER, type ThemeComment, themeComments } from "./keywords";

const Q = "What would make the biggest difference?";
const c = (text: string, question = Q): ThemeComment => ({ itemId: question === Q ? "q1" : "q2", question, text });

// A fixed sample set, written for this test.
const SAMPLE = [
  "The workload has been too much since the spring; we are stretched thin.",
  "Too many deadlines at once. People are working evenings to keep up.",
  "More updates from leadership about where the company is heading.",
  "I would like clearer priorities and fewer meetings.",
  "Better training and a real career path for people in my role.",
  "A mentor programme would help new starters grow.",
  "Our laptops and software are slow and hold us back.",
  "Say thank you more often when people go the extra mile.",
  "Parking near the office.",
  "",
].map((t) => c(t));

describe("matchingStems", () => {
  it("matches the start of words, and phrases", () => {
    expect(matchingStems("Communication could be better", ["communicat"])).toEqual(["communicat"]);
    expect(matchingStems("We miscommunicate", ["communicat"])).toEqual([]);
    expect(matchingStems("Too much to do!", ["too much"])).toEqual(["too much"]);
    expect(matchingStems("PAY is low", ["pay"])).toEqual(["pay"]);
  });
});

describe("themeComments", () => {
  const themes = themeComments(SAMPLE);
  const theme = (name: string) => themes.find((t) => t.name === name);

  it("groups the sample comments into themes with counts", () => {
    // Biggest first, ties by name. A comment can be in more than one theme.
    expect(themes.map((t) => [t.name, t.count])).toEqual([
      ["Clarity and priorities", 2],
      ["Communication", 2],
      ["Growth and development", 2],
      ["Workload and time", 2],
      ["Flexibility and balance", 1],
      ["Managers and leadership", 1],
      ["Recognition", 1],
      ["Tools, systems and resources", 1],
      [OTHER, 1],
    ]);
  });

  it("lists the matching keywords, most common first", () => {
    expect(theme("Workload and time")!.keywords).toContain("too much");
    expect(theme("Tools, systems and resources")!.keywords.sort()).toEqual(["laptop", "software"]);
  });

  it("puts comments that match nothing under Other, and skips empty ones", () => {
    expect(theme(OTHER)!.examples.map((e) => e.text)).toEqual(["Parking near the office."]);
    expect(themes.reduce((n, t) => n + t.examples.length, 0)).toBeGreaterThan(0);
    expect(themes.flatMap((t) => t.examples).some((e) => e.text === "")).toBe(false);
  });

  it("gives at most 3 examples, chosen the same way every time", () => {
    const many = Array.from({ length: 8 }, (_, i) => c(`Comment ${i}: the workload is high and deadlines are tight.`));
    const result = themeComments(many);
    expect(result[0].count).toBe(8);
    expect(result[0].examples).toHaveLength(MAX_EXAMPLES);
    expect(themeComments([...many].reverse())).toEqual(result);
  });

  it("never shows the same wording twice as an example", () => {
    const result = themeComments([c("Too much work."), c("too much work."), c("Too much work.", "Other question"), c("Too much, honestly.")]);
    expect(result[0].count).toBe(4);
    const shown = result[0].examples.map((e) => e.text.toLowerCase());
    expect(shown).toHaveLength(2);
    expect(new Set(shown)).toEqual(new Set(["too much work.", "too much, honestly."]));
  });

  it("gives the same themes whatever order the comments arrive in", () => {
    expect(themeComments([...SAMPLE].reverse())).toEqual(themes);
  });

  it("returns nothing for no comments", () => {
    expect(themeComments([])).toEqual([]);
  });
});
