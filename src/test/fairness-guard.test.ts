/**
 * Keeps the optional fairness fields (gender, age band and the like) where
 * they belong: practitioner and owner pages, the CSV import, the person's
 * own data download, the plan page notice (field names only) and the
 * fairness check (totals for groups of 5 or more). Never the open API, never AI, never manager pages,
 * never share links. A new reader must be added here on purpose.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const MAY_READ = new Set([
  "src/db/schema.ts",
  "src/lib/data/fairness-fields.ts",
  "src/lib/data/people.ts", // the person's own data download
  "src/lib/data/people-import.ts", // CSV import
  "src/lib/data/plan-page.ts", // field names only, for the plan page notice
  "src/app/dashboard/people/page.tsx",
  "src/app/dashboard/people/actions.ts",
  "src/app/dashboard/people/[pid]/edit/page.tsx",
  "src/app/dashboard/people/import/actions.ts",
  "src/app/dashboard/settings/page.tsx",
  "src/app/dashboard/settings/actions.ts",
  "src/app/dashboard/settings/fairness-fields-form.tsx",
  "src/lib/data/fairness-check.ts", // totals for groups of 5+ only (comparisonGroups)
  "src/lib/data/fairness-360.ts", // averages for groups of 5+ only, through the cohort view log
  "src/db/sample-release5.ts", // writes the sample field's made-up values for the demo
]);

/** Never, whatever is added above. */
const NEVER = [
  /^src\/lib\/ai\//,
  /^src\/lib\/api\//,
  /^src\/app\/api\//,
  /^src\/app\/manager\//,
  /^src\/app\/r\//,
  /^src\/app\/s\//,
  /^src\/app\/f\//,
  /^src\/app\/p\//,
  /^src\/lib\/data\/ai/,
  /^src\/lib\/data\/manager-/,
  /^src\/lib\/data\/team-results/,
  /share/,
];

/** Functions of allowed modules that hand fairness values on. Files on a NEVER path may not import them. */
const CARRIERS = ["exportPerson", "fairnessValuesFor", "getPersonFairness", "planImport", "applyImport", "getFairnessCheck", "groupingRows", "getFairness360", "rows360"];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|js|mjs)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const files = [...sourceFiles("src"), ...sourceFiles("scripts")].map((f) => [relative(".", f).replaceAll("\\", "/"), readFileSync(f, "utf8")] as const);
const touches = /fairness-fields['"`]|\bfairness(?:Value|Field)\b|\bfairness_(?:field|value)\b/;

describe("fairness fields stay with practitioners", () => {
  it("finds the source files", () => expect(files.length).toBeGreaterThan(100));

  it("only the listed files read fairness fields", () => {
    const readers = files.filter(([, text]) => touches.test(text)).map(([path]) => path);
    expect(readers.filter((p) => !MAY_READ.has(p))).toEqual([]);
  });

  it("the API, AI, manager pages, survey pages and share links never do, even through an allowed module", () => {
    for (const path of MAY_READ) expect(NEVER.some((re) => re.test(path)), path).toBe(false);
    const carriers = new RegExp(`\\b(?:${CARRIERS.join("|")})\\b`);
    const via = files.filter(([path, text]) => NEVER.some((re) => re.test(path)) && carriers.test(text)).map(([path]) => path);
    expect(via).toEqual([]);
  });
});
