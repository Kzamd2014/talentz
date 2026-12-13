import { describe, expect, it } from "vitest";
import { addDays, addMonths, isOverdue, isRhythm, nextCheckIn } from "./check-ins";
import { actionCounts, goalProgress } from "./progress";
import { validateCheckIn } from "./validate";

describe("check-in dates", () => {
  it("adds months, keeping to the end of a shorter month", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-11-15", 3)).toBe("2027-02-15");
    expect(addMonths("2026-12-31", 1)).toBe("2027-01-31");
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
  });

  it("works out the next check-in from the rhythm", () => {
    const base = { since: "2026-12-13", reviewOn: "2027-03-01", lastHeldOn: null };
    expect(nextCheckIn({ ...base, rhythm: "none" })).toBeNull();
    expect(nextCheckIn({ ...base, rhythm: "monthly" })).toBe("2027-01-13");
    expect(nextCheckIn({ ...base, rhythm: "quarterly" })).toBe("2027-03-13");
    expect(nextCheckIn({ ...base, rhythm: "review_date" })).toBe("2027-03-01");
    expect(nextCheckIn({ ...base, rhythm: "review_date", reviewOn: null })).toBeNull();
    // Once the review's check-in is held, nothing is due until the date moves.
    expect(nextCheckIn({ ...base, rhythm: "review_date", lastHeldOn: "2027-03-01" })).toBeNull();
    expect(nextCheckIn({ ...base, rhythm: "review_date", lastHeldOn: "2027-02-01" })).toBe("2027-03-01");
  });

  it("knows the rhythms and when an action is overdue", () => {
    expect(isRhythm("monthly")).toBe(true);
    expect(isRhythm("weekly")).toBe(false);
    expect(isOverdue({ dueOn: "2026-12-12", status: "in_progress" }, "2026-12-13")).toBe(true);
    expect(isOverdue({ dueOn: "2026-12-13", status: "not_started" }, "2026-12-13")).toBe(false);
    expect(isOverdue({ dueOn: "2026-12-01", status: "done" }, "2026-12-13")).toBe(false);
    expect(isOverdue({ dueOn: null, status: "not_started" }, "2026-12-13")).toBe(false);
  });
});

describe("progress", () => {
  const goals = [
    { id: "g1", competency: "Coaching", currentLevel: 2, targetLevel: 4, actions: [{ dueOn: "2026-11-01", status: "done" }, { dueOn: "2026-12-01", status: "not_started" }] },
    { id: "g2", competency: "Listening", currentLevel: 3, targetLevel: 3, actions: [{ dueOn: null, status: "in_progress" }] },
  ];

  it("follows each goal from the start through each check-in", () => {
    const p = goalProgress(goals, [{ heldOn: "2026-10-01", levels: { g1: 3 } }, { heldOn: "2026-11-01", levels: { g1: 3, g2: 4 } }], "2026-09-01");
    expect(p[0].points).toEqual([
      { date: "2026-09-01", level: 2, label: "Start" },
      { date: "2026-10-01", level: 3, label: "Check-in 1" },
      { date: "2026-11-01", level: 3, label: "Check-in 2" },
    ]);
    expect(p[0]).toMatchObject({ start: 2, latest: 3, target: 4, gap: 1 });
    // A goal added after the first check-in has no level there.
    expect(p[1].points.map((x) => x.label)).toEqual(["Start", "Check-in 2"]);
    expect(p[1]).toMatchObject({ latest: 4, gap: -1 });
  });

  it("counts done and overdue actions", () => {
    expect(actionCounts(goals, "2026-12-13")).toEqual({ total: 3, done: 1, overdue: 1, open: 2 });
  });
});

describe("check-in form", () => {
  const today = "2026-12-13";
  it("needs a past date and a level for every goal", () => {
    expect(validateCheckIn({ heldOn: "2026-12-10", note: " Fine ", levels: { a: "3", b: "5" } }, ["a", "b"], today)).toEqual({
      ok: true,
      checkIn: { heldOn: "2026-12-10", note: "Fine", levels: { a: 3, b: 5 } },
    });
    const bad = validateCheckIn({ heldOn: "2026-12-14", note: "", levels: { a: "6" } }, ["a", "b"], today);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors).sort()).toEqual(["heldOn", "levels"]);
    // Levels for goals that aren't on the form are ignored.
    const extra = validateCheckIn({ heldOn: today, note: "", levels: { a: "2", z: "4" } }, ["a"], today);
    expect(extra.ok && extra.checkIn.levels).toEqual({ a: 2 });
  });

  it("needs a note when the plan has no goals", () => {
    const none = validateCheckIn({ heldOn: today, note: "", levels: {} }, [], today);
    expect(!none.ok && none.errors.note).toMatch(/note/);
    expect(validateCheckIn({ heldOn: "", note: "x".repeat(2001), levels: {} }, [], today).ok).toBe(false);
  });
});
