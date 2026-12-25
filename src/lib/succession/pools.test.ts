import { describe, expect, it } from "vitest";
import { countPool, coverSentence, isThin, poolsSummary } from "./pools";
import type { Readiness } from "./readiness";

const pool = (...r: Readiness[]) => countPool(r.map((readiness) => ({ readiness })));

describe("talent pool figures", () => {
  it("counts people by readiness", () => {
    expect(pool("ready_now", "three_plus_years", "ready_now")).toEqual({ people: 3, ready_now: 2, one_to_two_years: 0, three_plus_years: 1 });
  });

  it("calls a pool thin only while fewer people are ready now than the aim", () => {
    expect(isThin(pool("ready_now"), 2)).toBe(true);
    expect(isThin(pool("ready_now", "ready_now"), 2)).toBe(false);
    expect(isThin(pool("one_to_two_years", "one_to_two_years"), 1)).toBe(true);
    expect(isThin(pool(), 1)).toBe(true);
    expect(poolsSummary([{ counts: pool("ready_now"), readyAim: 1 }, { counts: pool(), readyAim: 1 }])).toEqual({ pools: 2, thin: 1 });
  });

  it("says why in plain words", () => {
    expect(coverSentence(pool(), 2)).toBe("No one is in this pool yet. The aim is 2 ready now.");
    expect(coverSentence(pool("ready_now"), 1)).toBe("1 ready now, which meets the aim of 1.");
    expect(coverSentence(pool("ready_now", "one_to_two_years"), 3)).toBe("1 ready now, 2 short of the aim of 3. 1 more is ready in 1-2 years.");
    expect(coverSentence(pool("three_plus_years"), 1)).toBe("No one ready now, 1 short of the aim of 1. No one is ready in 1-2 years.");
  });
});
