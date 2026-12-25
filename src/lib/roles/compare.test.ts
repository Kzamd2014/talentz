import { describe, expect, it } from "vitest";
import { compareRoles, comparisonSummary, differenceText, goalReason } from "./compare";

const c = (name: string, level: number, looksLike = "") => ({ name, level, looksLike });

describe("compareRoles", () => {
  const rows = compareRoles(
    [c("Same", 3), c("Up one", 2), c("planning  WORK", 1), c("Down", 4), c("Only first", 2, "old")],
    [c("Same", 3), c("New", 2), c("Up one", 3), c("Planning work", 4, "Plans"), c("Down", 3)],
  );
  it("matches names ignoring case and spacing, and puts the biggest steps first", () => {
    expect(rows.map((r) => [r.name, r.from, r.to, differenceText(r)])).toEqual([
      ["Planning work", 1, 4, "3 levels higher"],
      ["Up one", 2, 3, "1 level higher"],
      ["New", null, 2, "New"],
      ["Same", 3, 3, "Same level"],
      ["Down", 4, 3, "1 level lower"],
      ["Only first", 2, null, "No longer needed"],
    ]);
    expect(rows[0].looksLike).toBe("Plans");
    expect(rows.at(-1)?.looksLike).toBe("old");
  });
  it("sums up in a sentence, leaving out what is zero", () => {
    expect(comparisonSummary(rows, "Lead", "Manager")).toBe(
      "Of 6 competencies in either role, Manager asks for a higher level in 2, adds 1, keeps 1 at the same level, asks for a lower level in 1 and doesn't ask for 1, compared with Lead.",
    );
    expect(comparisonSummary(compareRoles([c("A", 1)], [c("A", 1)]), "X", "Y")).toBe("Of 1 competency in either role, Y keeps 1 at the same level, compared with X.");
  });
});

it("explains a goal to the person", () => {
  expect(goalReason("Manager", c("Planning", 4, "Balances plans."))).toBe("Manager asks for level 4, Guiding. What that looks like: Balances plans.");
  expect(goalReason("Manager", c("Planning", 4))).toBe("Manager asks for level 4, Guiding.");
});
