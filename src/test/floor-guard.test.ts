/**
 * Keeps the anonymity floor in one place. src/lib/privacy/floor.ts decides
 * what may be shown; nothing else compares a count against the floor or does
 * arithmetic with it. A new view that needs a rule adds it to floor.ts, so
 * the guarantee doesn't depend on every caller repeating the same subtraction.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const root = "src";
const FLOOR_MODULE = "src/lib/privacy/floor.ts";

/** Files that may import the number itself: to print it, or to report how many more are needed. */
const MAY_IMPORT = new Set([
  FLOOR_MODULE,
  "src/lib/privacy/notice.ts", // prints the number in the privacy notice
  "src/lib/data/results.ts", // `needed` in the locked state
  "src/lib/data/feedback-results.ts", // `needed` in the locked state
  "src/app/dashboard/assessments/[id]/page.tsx", // tells the next-step guide how many are needed
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

const files = sourceFiles(root).map((f) => [relative(".", f).replaceAll("\\", "/"), readFileSync(f, "utf8")] as const);

describe("the anonymity floor lives in one module", () => {
  it("finds the source files", () => expect(files.length).toBeGreaterThan(100));

  it("nothing outside floor.ts compares a count against the floor or does arithmetic with it", () => {
    const compares = /(?:[<>]=?|[+\-*/]|===?|!==?)\s*ANONYMITY_FLOOR\b|\bANONYMITY_FLOOR\s*(?:[<>]=?|[+\-*/]|===?|!==?)/;
    const offenders = files.filter(([path, text]) => path !== FLOOR_MODULE && compares.test(text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""))).map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it("only a few files import the number itself", () => {
    const importers = files.filter(([, text]) => /\bANONYMITY_FLOOR\b/.test(text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""))).map(([path]) => path);
    expect(importers.filter((p) => !MAY_IMPORT.has(p))).toEqual([]);
  });

  it("the old copies of the rule are gone from scoring", () => {
    const score = files.find(([p]) => p === "src/lib/scoring/score.ts")![1];
    for (const name of ["groupsToShow", "statementsToWithhold", "safeToUpdate", "ANONYMITY_FLOOR"]) expect(score).not.toContain(`function ${name}`);
    expect(score).not.toMatch(/export const ANONYMITY_FLOOR/);
  });
});
