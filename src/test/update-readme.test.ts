import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { END, KEEP, START, addEntry, cleanTitle } from "../../scripts/update-readme.mjs";

const pr = (number: number, title = `Change ${number}`) => ({
  number,
  title,
  mergedAt: "2026-12-13T17:26:26Z",
  url: `https://github.com/Kzamd2014/talentz/pull/${number}`,
});
const readme = (lines: string[] = []) =>
  `# Talentz\n\n## Recent changes\n\n${START}\n${lines.join("\n")}${lines.length ? "\n" : ""}${END}\n\n## License\n`;
const listed = (text: string) =>
  text.slice(text.indexOf(START) + START.length, text.indexOf(END)).trim().split("\n");

describe("README recent changes", () => {
  it("adds a merged pull request at the top and leaves the rest of the README alone", () => {
    const after = addEntry(readme(["- 2026-12-12: Older ([#5](https://github.com/Kzamd2014/talentz/pull/5))"]), pr(6));
    expect(listed(after)).toEqual([
      "- 2026-12-13: Change 6 ([#6](https://github.com/Kzamd2014/talentz/pull/6))",
      "- 2026-12-12: Older ([#5](https://github.com/Kzamd2014/talentz/pull/5))",
    ]);
    expect(after.startsWith("# Talentz\n\n## Recent changes\n\n")).toBe(true);
    expect(after.endsWith(`${END}\n\n## License\n`)).toBe(true);
  });

  it("starts an empty list", () => {
    expect(listed(addEntry(readme(), pr(1)))).toHaveLength(1);
  });

  it("does not list the same pull request twice when the workflow is re-run", () => {
    const once = addEntry(readme(), pr(7, "First title"));
    const twice = addEntry(once, pr(7, "Renamed"));
    expect(listed(twice)).toEqual(["- 2026-12-13: Renamed ([#7](https://github.com/Kzamd2014/talentz/pull/7))"]);
  });

  it(`keeps only the newest ${KEEP}`, () => {
    let text = readme();
    for (let n = 1; n <= KEEP + 3; n++) text = addEntry(text, pr(n));
    const lines = listed(text);
    expect(lines).toHaveLength(KEEP);
    expect(lines[0]).toContain(`[#${KEEP + 3}]`);
    expect(lines.at(-1)).toContain("[#4]");
  });

  it("keeps a title to one plain line with no HTML", () => {
    expect(cleanTitle("Fix <script>alert(1)</script>\nsecond line")).toBe("Fix scriptalert(1)/script second line");
    expect(cleanTitle("x".repeat(200))).toHaveLength(120);
  });

  it("refuses a README without the markers", () => {
    expect(() => addEntry("# Talentz\n", pr(1))).toThrow(/markers/);
  });

  it("finds the markers in the real README", () => {
    const real = readFileSync("README.md", "utf8");
    expect(() => addEntry(real, pr(9999))).not.toThrow();
  });
});
