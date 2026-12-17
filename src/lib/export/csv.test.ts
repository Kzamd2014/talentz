import { describe, expect, it } from "vitest";
import { csvCell } from "./csv";

describe("csvCell", () => {
  it("quotes values and doubles quotes inside", () => {
    expect(csvCell('Kim "KL" Lee')).toBe('"Kim ""KL"" Lee"');
  });
  it("stops spreadsheet formulas", () => {
    for (const v of ["=HYPERLINK(1)", "+1", "-2", "@SUM(A1)", "\tx", "\rx"]) expect(csvCell(v)).toBe(`"'${v}"`);
    expect(csvCell("kim@example.com")).toBe('"kim@example.com"');
  });
});
