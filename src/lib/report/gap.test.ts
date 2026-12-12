import { describe, expect, it } from "vitest";
import { formatGap } from "./gap";

describe("formatGap", () => {
  it("shows a shortfall with a minus sign so it never reads as a gain", () => {
    expect(formatGap(0.77)).toBe("\u22120.77");
    expect(formatGap(1.8)).toBe("\u22121.80");
  });

  it("shows a score above target with a plus sign", () => {
    expect(formatGap(-0.15)).toBe("+0.15");
  });

  it("shows On target when the score matches, including rounding leftovers", () => {
    expect(formatGap(0)).toBe("On target");
    expect(formatGap(0.001)).toBe("On target");
    expect(formatGap(-0.004)).toBe("On target");
  });
});
