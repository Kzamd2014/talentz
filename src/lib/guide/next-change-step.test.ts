import { describe, expect, it } from "vitest";
import { nextChangeStep } from "./next-change-step";

const at = (groups: number, assessments: number, planSaved: boolean) => nextChangeStep({ groups, assessments, planSaved })?.action.to;

describe("nextChangeStep", () => {
  it("goes from who is affected to a readiness survey to the plan, then stops", () => {
    expect(at(0, 0, false)).toBe("affected");
    expect(at(2, 0, false)).toBe("assessment");
    expect(at(2, 1, false)).toBe("plan");
    expect(at(2, 1, true)).toBeUndefined();
  });

  it("doesn't send someone back to who is affected once they have begun elsewhere", () => {
    expect(at(0, 1, false)).toBe("plan");
    expect(at(0, 0, true)).toBe("assessment");
    expect(at(0, 1, true)).toBeUndefined();
  });
});
