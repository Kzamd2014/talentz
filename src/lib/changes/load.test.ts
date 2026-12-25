import { describe, expect, it } from "vitest";
import { type LoadChange, loadLevel, loadView, overlapping } from "./load";

const today = "2027-01-10";
const c = (name: string, startDate: string, goLiveDate: string | null, groups: string[] = ["Sales"]): LoadChange => ({ id: name, name, startDate, goLiveDate, groups });

describe("loadView", () => {
  it("counts changes from their start until 30 days after go-live", () => {
    const view = loadView([c("A", "2026-12-01", "2027-02-10")], today);
    expect(view.months).toHaveLength(12);
    expect(view.months[0]).toBe("2027-01-01");
    // Feb 10 + 30 days is Mar 12.
    expect(view.groups[0].months.slice(0, 4).map((m) => m.count)).toEqual([1, 1, 1, 0]);
    expect(view.groups[0].months[1].goLives).toEqual(["A"]);
    expect(view.groups[0].busiest).toBeNull();
  });

  it("finds each group's busiest time and puts the busiest group first", () => {
    const view = loadView(
      [
        c("A", "2026-12-01", "2027-03-01", ["Sales", "Operations"]),
        c("B", "2027-02-01", "2027-06-01", ["Operations"]),
        c("C", "2027-02-15", "2027-05-01", ["operations "]),
      ],
      today,
    );
    expect(view.groups.map((g) => g.name)).toEqual(["Operations", "Sales"]);
    expect(view.groups[0].busiest).toEqual({
      changes: ["A", "B", "C"].map((name) => ({ id: name, name, size: null })),
      load: { size: 0, partial: true },
      from: "2027-02-15",
      to: "2027-03-31",
    });
  });

  it("doesn't call changes in the same month an overlap when one ends before the next starts", () => {
    const view = loadView([c("A", "2026-10-01", "2026-12-15"), c("B", "2027-01-20", "2027-04-01")], today);
    expect(view.groups[0].months[0].count).toBe(1);
    expect(view.groups[0].busiest).toBeNull();
  });

  it("leaves out changes that have settled and flags ones with no go-live date or groups", () => {
    const view = loadView([c("Old", "2026-01-01", "2026-12-10"), c("Open", "2026-06-01", null), c("Nobody", "2027-02-01", "2027-03-01", [])], today);
    expect(view.changes).toBe(2);
    expect(view.withoutGoLive.map((x) => x.name)).toEqual(["Open"]);
    expect(view.withoutGroups.map((x) => x.name)).toEqual(["Nobody"]);
    expect(view.groups[0].months.every((m) => m.count === 1)).toBe(true);
  });

  it("leaves the end open when an overlap runs past the months shown", () => {
    expect(loadView([c("A", "2026-06-01", null), c("B", "2026-07-01", null)], today).groups[0].busiest).toMatchObject({ from: today, to: null });
  });

  it("finds bunched go-lives once each, and the groups that share them", () => {
    const view = loadView(
      [
        c("Past", "2026-11-01", "2027-01-05"),
        c("A", "2026-12-01", "2027-02-01", ["Sales", "IT"]),
        c("B", "2026-12-01", "2027-02-15", ["Sales"]),
        c("C", "2026-12-01", "2027-03-03", ["IT"]),
        c("D", "2026-12-01", "2027-04-03", ["IT"]),
      ],
      today,
    );
    // A to C is exactly 30 days; C to D is 31.
    expect(view.bunches).toHaveLength(1);
    expect(view.bunches[0]).toMatchObject({ days: 30, sharedGroups: ["IT", "Sales"] });
    expect(view.bunches[0].goLives.map((g) => g.name)).toEqual(["A", "B", "C"]);
  });

  it("adds up recorded sizes for changes on the same day, and says when some are missing", () => {
    const sized = (name: string, start: string, goLive: string, sizes?: Record<string, number>) => ({ ...c(name, start, goLive, ["Sales", "IT"]), sizes });
    const view = loadView(
      [
        sized("A", "2026-12-01", "2027-02-10", { sales: 3, it: 1 }),
        sized("B", "2027-02-01", "2027-04-10", { sales: 2 }),
        // Starts after A has settled, so A and C never add up.
        sized("C", "2027-03-20", "2027-05-10", { sales: 3, it: 1 }),
      ],
      today,
    );
    const [sales, it] = view.groups;
    // The same number of changes at once, so the bigger total size goes first.
    expect([sales.name, it.name]).toEqual(["Sales", "IT"]);
    expect(sales.months.slice(0, 4).map((m) => m.load)).toEqual([3, 5, 5, 5].map((size) => ({ size, partial: false })));
    expect(it.months.slice(0, 2).map((m) => m.load)).toEqual([{ size: 1, partial: false }, { size: 1, partial: true }]);
    expect(sales.busiest).toMatchObject({ load: { size: 5, partial: false }, changes: [{ name: "A", size: 3 }, { name: "B", size: 2 }] });
    expect(view.withoutSize).toEqual([{ id: "B", name: "B", groups: ["IT"] }]);
  });

  it("marks a month by count or by size, whichever is stronger", () => {
    const level = (count: number, size: number) => loadLevel({ count, load: { size, partial: false } });
    expect([level(1, 2), level(1, 3), level(2, 0), level(2, 6), level(3, 0)]).toEqual([0, 1, 1, 2, 2]);
  });

  it("has nothing to say without changes", () => {
    expect(loadView([], today)).toMatchObject({ groups: [], bunches: [], changes: 0 });
  });
});

describe("overlapping", () => {
  const mine = c("Mine", "2027-02-01", "2027-04-01", ["Sales", "IT"]);

  it("names other changes that run at the same time for a shared group, and only the groups in common", () => {
    const others = [
      c("Shared", "2026-12-01", "2027-03-01", ["  sales", "Finance"]),
      c("Other groups", "2027-02-01", "2027-04-01", ["Finance"]),
      // Settled by Jan 31, the day before this one starts.
      c("Before", "2026-10-01", "2027-01-01", ["Sales"]),
      c("After", "2027-05-02", null, ["Sales"]),
      c("Open ended", "2027-05-01", null, ["IT"]),
    ];
    expect(overlapping("Mine", [mine, ...others], today)).toEqual([
      { id: "Shared", name: "Shared", groups: ["  sales"] },
      { id: "Open ended", name: "Open ended", groups: ["IT"] },
    ]);
  });

  it("leaves out an overlap that is already over, and a change it doesn't know", () => {
    expect(overlapping("Mine", [mine, c("Shared", "2026-12-01", "2027-02-10")], "2027-03-20")).toEqual([]);
    expect(overlapping("Gone", [mine], today)).toEqual([]);
  });
});
