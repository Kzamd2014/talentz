// @vitest-environment node
import { globSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

/**
 * listPlanActions and listTeamActions give every action in the organization,
 * including ones about people on the stakeholder map and every team's. Only
 * practitioners' pages may read them: not managers, share links, files or AI.
 */
it("only practitioners' Actions page and Home notice read everyone's actions", () => {
  const readers = globSync("src/**/*.{ts,tsx}")
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => !/\.test\.tsx?$/.test(f) && /\b(listPlanActions|listTeamActions)\(/.test(readFileSync(f, "utf8")));
  expect(readers.sort()).toEqual([
    "src/app/dashboard/actions/actions-notice.tsx",
    "src/app/dashboard/actions/page.tsx",
    "src/lib/data/plan-actions.ts",
    "src/lib/data/team-actions.ts",
  ]);
});
