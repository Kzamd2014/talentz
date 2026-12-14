#!/usr/bin/env node
/**
 * CI guard: the database tests, including the anonymity floor suites, must
 * have actually run. They skip themselves when DATABASE_URL is missing, which
 * is fine on a laptop but would let CI pass without checking the floor.
 *
 * Usage: node scripts/check-database-tests.mjs test-results/vitest.json
 * (the file Vitest's JSON reporter writes; see `npm run test:ci`).
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Suites that test the anonymity floor and org scoping against Postgres. */
export const FLOOR_SUITES = [
  "src/lib/data/results.test.ts",
  "src/lib/data/reruns.test.ts",
  "src/lib/data/ai.test.ts",
  "src/lib/data/plan.test.ts",
  "src/lib/data/survey.test.ts",
  "src/lib/data/invites.test.ts",
  "src/lib/data/org-isolation.test.ts",
  "src/lib/data/colleagues.test.ts",
  "src/lib/data/activity.test.ts",
  "src/lib/data/changes.test.ts",
  "src/lib/data/readiness.test.ts",
  "src/lib/data/stakeholders.test.ts",
  "src/lib/data/adoption.test.ts",
  "src/lib/data/change-plan.test.ts",
  "src/lib/data/change-report.test.ts",
  "src/lib/data/people.test.ts",
  "src/lib/data/retention.test.ts",
  "src/lib/data/dev-plans.test.ts",
  "src/lib/data/plan-page.test.ts",
  "src/lib/data/check-ins.test.ts",
  "src/lib/data/suggestions.test.ts",
  "src/lib/data/team-results.test.ts",
  "src/lib/data/team-changes.test.ts",
  "src/lib/data/manager-plans.test.ts",
];

/** Everything wrong with a Vitest JSON report, as plain sentences. Empty when all is well. */
export function problems(report, required = FLOOR_SUITES) {
  const found = [];
  const files = (report.testResults ?? []).map((file) => ({
    name: String(file.name).replaceAll("\\", "/"),
    tests: file.assertionResults ?? [],
  }));
  for (const suite of required) {
    const file = files.find((f) => f.name.endsWith(`/${suite}`) || f.name === suite);
    if (!file) {
      found.push(`${suite} did not run.`);
      continue;
    }
    if (!file.tests.some((t) => t.status === "passed")) found.push(`${suite} ran no tests (was DATABASE_URL set?).`);
  }
  for (const file of files) {
    for (const test of file.tests) {
      if (test.status !== "passed" && test.status !== "failed") {
        found.push(`${file.name}: "${test.fullName ?? test.title}" was ${test.status}. CI runs every test.`);
      }
    }
  }
  return found;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = process.argv[2] ?? "test-results/vitest.json";
  const found = problems(JSON.parse(readFileSync(path, "utf8")));
  if (found.length) {
    console.error("Database and anonymity floor tests did not all run:\n- " + found.join("\n- "));
    process.exit(1);
  }
  console.log(`All ${FLOOR_SUITES.length} anonymity floor suites ran, and no test was skipped.`);
}
