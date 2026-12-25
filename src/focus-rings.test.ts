// @vitest-environment node
import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const files = globSync("src/**/*.tsx").filter((f) => !f.endsWith(".test.tsx"));

function linesMatching(pattern: RegExp) {
  return files.flatMap((file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .flatMap((line, i) => (pattern.test(line) ? [`${file}:${i + 1}`] : [])),
  );
}

describe("keyboard focus marks", () => {
  it("finds the components", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  // In Tailwind 4, outline-none also switches off the style that
  // focus-visible:outline-2 relies on, so nothing is drawn.
  it("never pairs outline-none with a focus outline", () => {
    expect(linesMatching(/(?<![\w:-])outline-none(?=[\s"'`]).*focus-visible:outline-\d/)).toEqual([]);
  });

  // Windows high contrast drops rings (they are shadows). outline-hidden keeps
  // an outline there; outline-none leaves nothing.
  it("keeps an outline for high contrast wherever a ring is the focus mark", () => {
    expect(linesMatching(/outline-none.*focus-visible:ring-|focus-visible:ring-.*outline-none/)).toEqual([]);
  });

  // Half-strength rings measured 2.3:1 on the page color; 3:1 is the minimum.
  it("draws focus and error rings at full strength", () => {
    expect(linesMatching(/ring-(ring|destructive)\/\d/)).toEqual([]);
  });
});
