import { describe, expect, it } from "vitest";
import { FLOOR_SUITES, problems } from "../../scripts/check-database-tests.mjs";

const file = (name: string, statuses: string[]) => ({
  name: `/repo/${name}`,
  assertionResults: statuses.map((status, n) => ({ status, title: `test ${n}`, fullName: `test ${n}` })),
});
const allRan = () => ({ testResults: (FLOOR_SUITES as string[]).map((s) => file(s, ["passed", "passed"])) });

describe("CI check that the database floor tests ran", () => {
  it("passes when every floor suite ran", () => {
    expect(problems(allRan())).toEqual([]);
  });

  it("fails when the suites were skipped for a missing DATABASE_URL", () => {
    const report = { testResults: (FLOOR_SUITES as string[]).map((s) => file(s, ["skipped", "skipped"])) };
    const found: string[] = problems(report);
    expect(found.some((p) => p.includes("results.test.ts ran no tests"))).toBe(true);
    expect(found.some((p) => p.includes("was skipped"))).toBe(true);
  });

  it("fails when a floor suite is missing, or any test anywhere is skipped or todo", () => {
    const report = allRan();
    report.testResults = report.testResults.filter((f) => !f.name.endsWith("reruns.test.ts"));
    report.testResults.push(file("src/lib/other.test.ts", ["passed", "todo"]));
    expect(problems(report)).toEqual([
      "src/lib/data/reruns.test.ts did not run.",
      '/repo/src/lib/other.test.ts: "test 1" was todo. CI runs every test.',
    ]);
  });
});
