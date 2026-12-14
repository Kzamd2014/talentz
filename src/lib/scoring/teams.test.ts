import { describe, expect, it } from "vitest";
import type { ScoringResponse } from "./score";
import { teamsToShow } from "./teams";

/** n responses in a group, each rating every statement given (or "don't know" for those in dk). */
const people = (tag: string | null, n: number, items = ["s1", "s2"], dk: string[] = []): ScoringResponse[] =>
  Array.from({ length: n }, () => ({
    groupTag: tag,
    answers: items.map((itemId) => ({ itemId, rating: dk.includes(itemId) ? null : 4, dontKnow: dk.includes(itemId), comment: null })),
  }));
const ids = ["s1", "s2"];

describe("which of a manager's teams can be shown", () => {
  it("shows a team of 5 or more, and nothing below the floor", () => {
    const r = [...people("Sales", 6), ...people("Ops", 4), ...people("Support", 8), ...people("Other", 5)];
    const v = teamsToShow(r, [{ id: "A", tags: ["sales"] }, { id: "B", tags: ["Ops"] }], ids);
    expect([...v.shown]).toEqual(["A"]);
    expect(v.members.get("A")).toHaveLength(6);
  });

  it("matches group tags without regard to case or spaces", () => {
    const v = teamsToShow([...people("  SALES ", 5), ...people("x", 5)], [{ id: "A", tags: ["Sales"] }], ids);
    expect(v.shown.has("A")).toBe(true);
  });

  it("hides teams when the rest of the organization would be 1 to 4 people", () => {
    // Two teams of 6 and 3 others: org total minus both teams = 3.
    const r = [...people("a", 6), ...people("b", 6), ...people("c", 3)];
    const v = teamsToShow(r, [{ id: "A", tags: ["a"] }, { id: "B", tags: ["b"] }], ids);
    expect(v.shown.size).toBe(1);
  });

  it("hides the larger of two nested teams when the difference is 1 to 4 people", () => {
    // B contains A's group plus 3 more: B minus A would show those 3.
    const r = [...people("a", 6), ...people("b", 3), ...people(null, 10)];
    const v = teamsToShow(r, [{ id: "A", tags: ["a"] }, { id: "B", tags: ["a", "b"] }], ids);
    expect(v.shown.has("A")).toBe(true);
    expect(v.shown.has("B")).toBe(false);
  });

  it("shows both nested teams when the difference is at least 5", () => {
    const r = [...people("a", 6), ...people("b", 5), ...people(null, 10)];
    const v = teamsToShow(r, [{ id: "A", tags: ["a"] }, { id: "B", tags: ["a", "b"] }], ids);
    expect([...v.shown].sort()).toEqual(["A", "B"]);
  });

  it("hides a team that is an org-level group plus 1 to 4 others", () => {
    // The organization shows group "a" (6); the team adds "b" (3): team minus group a = 3.
    const r = [...people("a", 6), ...people("b", 3), ...people(null, 10)];
    expect(teamsToShow(r, [{ id: "A", tags: ["a", "b"] }], ids).shown.size).toBe(0);
    // With no org-level group inside it, the team of 9 is fine.
    const split = [...people("a1", 3), ...people("a2", 3), ...people("b", 3), ...people(null, 10)];
    expect(teamsToShow(split, [{ id: "A", tags: ["a1", "a2", "b"] }], ids).shown.size).toBe(1);
  });

  it("hides a team when an org-level group outside it leaves 1 to 4 others", () => {
    // The organization shows group "x" (10). Total 19 minus x minus the team (6) = 3.
    const r = [...people("x", 10), ...people("t", 6), ...people("y", 3)];
    expect(teamsToShow(r, [{ id: "T", tags: ["t"] }], ids).shown.size).toBe(0);
    // With 5 others, it is fine.
    const more = [...people("x", 10), ...people("t", 6), ...people("y1", 3), ...people("y2", 2)];
    expect(teamsToShow(more, [{ id: "T", tags: ["t"] }], ids).shown.size).toBe(1);
  });

  it("leaves out a statement when too few in the team rated it", () => {
    // In team A, 3 of 6 chose "don't know" on s2: only 3 ratings.
    const r = [...people("a1", 3), ...people("a2", 3, ids, ["s2"]), ...people(null, 10)];
    const v = teamsToShow(r, [{ id: "A", tags: ["a1", "a2"] }], ids);
    expect(v.shown.has("A")).toBe(true);
    expect([...v.withheld.get("A")!]).toEqual(["s2"]);
  });

  it("keeps the organization's own statement withholds for a team that is an org-level group", () => {
    const r = [...people("a", 3), ...people("a", 3, ids, ["s2"]), ...people(null, 10)];
    const v = teamsToShow(r, [{ id: "A", tags: ["a"] }], ids);
    expect(v.shown.has("A")).toBe(true);
    expect([...v.withheld.get("A")!]).toEqual(["s2"]);
  });

  it("leaves out a statement when the total minus an org-level group and the team leaves 1 to 4 ratings", () => {
    // s2: 18 ratings in all, group x 10, the team 6: 2 others left.
    const r = [...people("x", 10), ...people("t1", 3), ...people("t2", 3), ...people(null, 2), ...people(null, 3, ids, ["s2"])];
    const v = teamsToShow(r, [{ id: "T", tags: ["t1", "t2"] }], ids);
    expect(v.shown.has("T")).toBe(true);
    expect([...v.withheld.get("T")!]).toEqual(["s2"]);
  });
});
