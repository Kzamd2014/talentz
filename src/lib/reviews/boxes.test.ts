import { describe, expect, it } from "vitest";
import { BOXES, boxByNumber, boxLabel, boxOf, GRID_ROWS, movementOf } from "./boxes";

describe("nine boxes", () => {
  it("has one box for each pair of levels, in grid order", () => {
    expect(new Set(BOXES.map((b) => `${b.performance}/${b.potential}`)).size).toBe(9);
    expect(GRID_ROWS.flat().sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    for (const row of GRID_ROWS) expect(new Set(row.map((n) => boxByNumber(n)?.potential)).size).toBe(1);
  });

  it("keeps the approved names", () => {
    expect(BOXES.map((b) => b.name)).toEqual([
      "Ready for more",
      "Growing fast",
      "Untapped",
      "Strong contributor",
      "Steady core",
      "Needs support",
      "Trusted expert",
      "Solid in role",
      "Off track",
    ]);
  });

  it("finds the box of a placement and labels it", () => {
    expect(boxOf({ performance: "high", potential: "high" })?.box).toBe(1);
    expect(boxOf({ performance: "low", potential: "medium" })?.box).toBe(6);
    expect(boxOf({ performance: "high", potential: null })).toBeNull();
    expect(boxLabel(BOXES[0])).toBe("Box 1, Ready for more: high performance, high potential");
    expect(boxByNumber("9")?.name).toBe("Off track");
    expect(boxByNumber("10")).toBeNull();
  });

  it("describes movement", () => {
    const b = (n: number) => boxByNumber(n)!;
    expect(movementOf(null, b(5))).toBe("new");
    expect(movementOf(b(5), b(5))).toBe("same");
    expect(movementOf(b(5), b(1))).toBe("up");
    expect(movementOf(b(5), b(4))).toBe("up");
    expect(movementOf(b(1), b(9))).toBe("down");
    expect(movementOf(b(3), b(7))).toBe("mixed");
  });
});
