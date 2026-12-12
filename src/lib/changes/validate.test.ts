import { describe, expect, it } from "vitest";
import { cleanDate, cleanRoundLabel, validateChange } from "./validate";

describe("change details", () => {
  it("accepts a change and tidies it", () => {
    expect(validateChange({ name: "  New   CRM ", description: " Moving sales to one system. ", startDate: "2027-01-10", goLiveDate: "2027-04-01" })).toEqual({
      ok: true,
      change: { name: "New CRM", description: "Moving sales to one system.", startDate: "2027-01-10", goLiveDate: "2027-04-01" },
    });
    expect(validateChange({ name: "Restructure", startDate: "2027-01-10", goLiveDate: "" })).toMatchObject({
      ok: true,
      change: { description: null, goLiveDate: null },
    });
  });

  it("explains what is wrong in plain words", () => {
    expect(validateChange({})).toEqual({
      ok: false,
      errors: ["Give the change a name.", "Enter the date the change starts."],
      fieldErrors: { name: "Give the change a name.", startDate: "Enter the date the change starts." },
    });
    expect(validateChange({ name: "x".repeat(121), startDate: "2027-02-30" })).toMatchObject({ ok: false, errors: [expect.stringMatching(/under 120/), "Enter the date the change starts."] });
    expect(validateChange({ name: "A", startDate: "2027-03-01", goLiveDate: "2027-02-01" })).toMatchObject({
      ok: false,
      fieldErrors: { goLiveDate: "The go-live date can't be before the start date." },
    });
    expect(validateChange({ name: "A", startDate: "2027-03-01", goLiveDate: "soon" })).toMatchObject({ ok: false });
    expect(validateChange({ name: "A", description: "d".repeat(1001), startDate: "2027-03-01" })).toMatchObject({ ok: false });
    expect(validateChange({ name: ["A"], startDate: 20270301 })).toMatchObject({ ok: false });
  });

  it("only takes real dates", () => {
    expect(cleanDate("2028-02-29")).toBe("2028-02-29");
    expect(cleanDate("2027-02-29")).toBeNull();
    expect(cleanDate("1999-01-01")).toBeNull();
    expect(cleanDate("2027-1-5")).toBeNull();
  });

  it("tidies round labels", () => {
    expect(cleanRoundLabel(" Baseline ")).toBe("Baseline");
    expect(cleanRoundLabel("")).toBeNull();
    expect(cleanRoundLabel("x".repeat(61))).toBe(false);
  });
});
