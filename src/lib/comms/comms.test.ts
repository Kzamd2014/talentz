import { describe, expect, it } from "vitest";
import { notYetPlanned, suggestComms, type SuggestInput, uncovered, weekday } from "./suggest";
import { validateComm } from "./validate";

const base: SuggestInput = {
  today: "2027-01-04", // a Monday
  startDate: "2026-12-01",
  goLiveDate: "2027-03-01",
  concern: "capacity",
  impacts: [
    { group: "Warehouse", people: 40, sizes: { tools: 3, tasks: 1, pay: 1 }, before: "Paper", after: "An app" },
    { group: "Finance", people: null, sizes: { goals: 1 }, before: null, after: null },
  ],
};

describe("suggestComms", () => {
  it("plans messages and training around go-live, sized to each group's change", () => {
    const list = suggestComms(base);
    expect(list.map((c) => [c.kind, c.audience, c.onDate])).toEqual([
      ["message", "Everyone", "2027-01-04"],
      ["message", "Everyone", "2027-01-25"],
      ["message", "Warehouse", "2027-02-01"],
      ["training", "Warehouse", "2027-02-08"],
      ["training", "Warehouse", "2027-03-15"],
      ["message", "Finance", "2027-02-15"],
      ["message", "Everyone", "2027-02-24"],
      ["message", "Everyone", "2027-03-31"],
    ]);
    expect(list[1].title).toBe("What we are pausing to make room");
    expect(list[2]).toMatchObject({ sender: "Line manager", channel: "Team meeting", body: expect.stringContaining("What changes most: tools and systems (large), daily tasks (small)") });
    // A small part of the work isn't in the training.
    expect(list[3].title).toBe("Practice before go-live: tools and systems");
  });

  it("only suggests what every saved item must also pass", () => {
    for (const c of suggestComms(base)) expect(validateComm(c)).toMatchObject({ ok: true });
  });

  it("never suggests a day that has passed or a weekend", () => {
    const list = suggestComms({ ...base, goLiveDate: "2027-01-08" });
    for (const c of list) {
      expect(c.onDate! >= base.today).toBe(true);
      expect([0, 6]).not.toContain(new Date(`${c.onDate}T00:00:00Z`).getUTCDay());
    }
    expect(weekday("2027-01-09", "2027-01-09")).toBe("2027-01-11");
    expect(weekday("2027-01-09", "2027-01-04")).toBe("2027-01-08");
  });

  it("leaves dates open with no go-live date, and looks back once live", () => {
    expect(suggestComms({ ...base, goLiveDate: null }).filter((c) => c.onDate)).toHaveLength(1);
    expect(suggestComms({ ...base, goLiveDate: "2027-01-01" }).map((c) => c.title)).toEqual(["What we heard, and what we changed"]);
  });

  it("offers only what isn't planned yet", () => {
    const list = suggestComms(base);
    expect(notYetPlanned(list, list)).toEqual([]);
    expect(notYetPlanned(list, [{ kind: "message", audience: "everyone ", title: "why this change is HAPPENING" }])).toHaveLength(list.length - 1);
  });
});

describe("uncovered", () => {
  it("lists groups with a medium or large change and nothing just for them", () => {
    expect(uncovered(base.impacts, [{ kind: "message", audience: "Everyone" }])).toEqual([{ group: "Warehouse", needs: ["message", "training"] }]);
    expect(uncovered(base.impacts, [{ kind: "message", audience: "warehouse" }])).toEqual([{ group: "Warehouse", needs: ["training"] }]);
  });
});

describe("validateComm", () => {
  it("tidies what was typed", () => {
    expect(validateComm({ kind: "training", audience: " Sales ", title: " Try  it ", sender: "", channel: "Email", onDate: "2027-02-01", body: "a\r\nb " })).toEqual({
      ok: true,
      comm: { kind: "training", audience: "Sales", title: "Try it", sender: null, channel: "Email", onDate: "2027-02-01", body: "a\nb" },
    });
  });
  it("refuses missing, long and made-up values", () => {
    const result = validateComm({ kind: "party", audience: "", title: {}, onDate: "2027-02-31", body: "x".repeat(6001), sender: "x".repeat(121) });
    expect(result.ok ? null : Object.keys(result.fieldErrors).sort()).toEqual(["audience", "body", "kind", "onDate", "sender", "title"]);
  });
});
