import { describe, expect, it } from "vitest";
import { overallSize, validateImpact } from "./validate";

describe("validateImpact", () => {
  it("tidies what was typed and keeps only the parts that change", () => {
    expect(validateImpact({ group: " Night   shift ", people: "1,200", tasks: "2", tools: "0", role: "", before: " Paper ", after: "" })).toEqual({
      ok: true,
      impact: { group: "Night shift", people: 1200, sizes: { tasks: 2 }, before: "Paper", after: null },
    });
  });

  it("needs a group and at least one size", () => {
    const result = validateImpact({ tasks: "0" });
    expect(result).toMatchObject({ ok: false, fieldErrors: { group: "Name the group.", sizes: expect.stringContaining("at least one") } });
  });

  it("refuses sizes outside 0 to 3 without also asking for one", () => {
    for (const bad of ["4", "-1", "1.5", "big"]) {
      const result = validateImpact({ group: "Sales", tasks: bad });
      expect(result.ok ? null : Object.keys(result.fieldErrors)).toEqual(["tasks"]);
    }
  });

  it("refuses people counts that aren't whole numbers above zero", () => {
    for (const bad of ["0", "-3", "2.5", "lots", "1,2", "99999999"]) expect(validateImpact({ group: "Sales", tasks: "1", people: bad })).toMatchObject({ ok: false });
    expect(validateImpact({ group: "Sales", tasks: "1", people: "" })).toMatchObject({ ok: true, impact: { people: null } });
  });

  it("refuses email addresses and long text", () => {
    const result = validateImpact({ group: "pat@example.com", tasks: "1", before: "Ask pat@example.com", after: "x".repeat(601) });
    expect(result.ok ? null : Object.keys(result.fieldErrors).sort()).toEqual(["after", "before", "group"]);
  });

  it("never trusts the shape of the input", () => {
    expect(validateImpact({ group: { a: 1 }, people: [], tasks: ["3"], before: 4 })).toMatchObject({ ok: false });
  });
});

describe("overallSize", () => {
  it("is the biggest part", () => {
    expect(overallSize({ tasks: 1, pay: 3, goals: 2 })).toBe(3);
    expect(overallSize({})).toBe(0);
  });
});
