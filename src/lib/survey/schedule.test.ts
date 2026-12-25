import { describe, expect, it } from "vitest";
import { closesAt, nextOpening, validateSchedule } from "./schedule";

const good = { everyMonths: "3", opensOn: "2027-03-01", openDays: "14", samePeople: "yes" };
const check = (over: Record<string, unknown> = {}) => validateSchedule({ ...good, ...over }, "2026-12-25");

describe("a repeating survey's schedule", () => {
  it("accepts the offered choices", () => {
    expect(check()).toEqual({ ok: true, schedule: { everyMonths: 3, opensOn: "2027-03-01", openDays: 14, samePeople: true } });
    expect(check({ samePeople: "no" })).toMatchObject({ schedule: { samePeople: false } });
  });

  it("refuses anything else, field by field", () => {
    const errors = (over: Record<string, unknown>) => {
      const r = check(over);
      return r.ok ? [] : Object.keys(r.errors);
    };
    expect(errors({ everyMonths: "2" })).toEqual(["everyMonths"]);
    expect(errors({ openDays: "400" })).toEqual(["openDays"]);
    expect(errors({ samePeople: undefined })).toEqual(["samePeople"]);
    for (const opensOn of ["", "2027-02-30", "2026-12-25", "2025-01-01", "2028-01-01", "tomorrow", 5]) expect(errors({ opensOn })).toEqual(["opensOn"]);
  });

  it("finds the next day still to come, without drifting from the end of the month", () => {
    expect(nextOpening("2027-01-31", 1, "2027-01-31")).toBe("2027-02-28");
    expect(nextOpening("2027-01-31", 1, "2027-03-01")).toBe("2027-03-31");
    // A round that waited a long time doesn't set off several at once.
    expect(nextOpening("2027-01-10", 3, "2027-12-01")).toBe("2028-01-10");
  });

  it("keeps to the 31st over several rounds, and never opens before the round before closes", () => {
    expect([1, 2, 3].map((n) => nextOpening("2027-01-31", 1, ["2027-01-31", "2027-02-28", "2027-03-31"][n - 1]))).toEqual(["2027-02-28", "2027-03-31", "2027-04-30"]);
    // Due March 1, opened late on March 31 for 2 weeks: April 1 would overlap.
    expect(nextOpening("2027-03-01", 1, "2027-04-14")).toBe("2027-05-01");
  });

  it("closes at the end of the last day", () => {
    expect(closesAt("2027-03-01", 14).toISOString()).toBe("2027-03-15T23:59:59.000Z");
  });
});
