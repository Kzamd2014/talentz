/**
 * Every server action needs a test (sign-in, org scoping, main path). This
 * finds every "use server" file and checks each exported action is named in
 * the test file next to it, so a new action can't land untested.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesUnder(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

const actionFiles = filesUnder("src")
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
  .filter((f) => /^\s*["']use server["']/.test(readFileSync(f, "utf8")));

describe("server action tests", () => {
  it("finds the server actions", () => {
    expect(actionFiles.length).toBeGreaterThanOrEqual(10);
  });

  it.each(actionFiles)("%s has a test naming each action", (file) => {
    const testFile = file.replace(/\.tsx?$/, ".test.ts");
    expect(existsSync(testFile), `add ${testFile}`).toBe(true);
    const source = readFileSync(file, "utf8");
    const tests = readFileSync(testFile, "utf8");
    const actions = [...source.matchAll(/export async function (\w+)/g)].map((m) => m[1]);
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) expect(tests, `${testFile} doesn't test ${action}`).toContain(`${action}(`);
  });
});
