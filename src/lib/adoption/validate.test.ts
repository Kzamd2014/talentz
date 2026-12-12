import { describe, expect, it } from "vitest";
import { cleanNumber, parseValuesCsv, validateMeasure, validateValue } from "./validate";

describe("cleanNumber", () => {
  it("reads plain numbers, thousands and percentages", () => {
    expect(["42", "42.5", "-3", "1,200", "80%", " 7 "].map(cleanNumber)).toEqual([42, 42.5, -3, 1200, 80, 7]);
    expect(["", "abc", "1,20", "1e5", "12 teams", "Infinity"].map(cleanNumber)).toEqual([null, null, null, null, null, null]);
  });
});

describe("validateMeasure", () => {
  it("tidies and accepts a measure", () => {
    expect(validateMeasure({ name: " Teams   on the new rota ", unit: " % ", target: "80" })).toEqual({
      ok: true,
      measure: { name: "Teams on the new rota", unit: "%", target: 80 },
    });
    expect(validateMeasure({ name: "Logins", unit: "", target: "" })).toEqual({ ok: true, measure: { name: "Logins", unit: null, target: null } });
  });

  it("refuses email addresses in labels, and bad targets", () => {
    const result = validateMeasure({ name: "Usage by sam@example.com", unit: "x@y.org", target: "lots" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.fieldErrors).sort()).toEqual(["name", "target", "unit"]);
  });
});

describe("validateValue", () => {
  it("needs a real date and a number", () => {
    expect(validateValue({ recordedOn: "2027-02-01", value: "55%" })).toEqual({ ok: true, row: { recordedOn: "2027-02-01", value: 55 } });
    expect(validateValue({ recordedOn: "2027-02-30", value: "x" })).toEqual({
      ok: false,
      errors: { recordedOn: "Enter the date of this value.", value: "Enter a number, such as 42." },
    });
  });
});

describe("parseValuesCsv", () => {
  it("reads pasted rows, skips a header, and reports bad lines by number", () => {
    const text = [
      "Date,Teams using it",
      "2027-01-15,20",
      "2027-02-15\t45%",
      "",
      "2027-03-15,\"1,200\"",
      "15/03/2027,50",
      "2027-04-15,many",
      "2027-05-15,60,extra",
      "2027-06-15,70,lee@example.com",
      "2027-01-15,25",
    ].join("\n");
    const { rows, problems } = parseValuesCsv(text);
    expect(rows).toEqual([
      { recordedOn: "2027-01-15", value: 25 },
      { recordedOn: "2027-02-15", value: 45 },
      { recordedOn: "2027-03-15", value: 1200 },
    ]);
    expect(problems.map((p) => p.line)).toEqual([6, 7, 8, 9]);
    expect(problems[0].message).toMatch(/YYYY-MM-DD/);
    expect(problems[3].message).toMatch(/email/);
  });

  it("refuses very long pastes", () => {
    const text = Array.from({ length: 501 }, (_, n) => `2027-01-01,${n}`).join("\n");
    expect(parseValuesCsv(text).problems[0].message).toMatch(/at most 500/);
  });
});
