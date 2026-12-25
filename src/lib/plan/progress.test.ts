import { describe, expect, it } from "vitest";
import { dueGroup, dueWords, progressSummary, progressWords, statusChanges, withIds } from "./progress";

describe("plan progress", () => {
  it("shows dates as people read them and leaves phrases alone", () => {
    expect(dueWords("2027-03-05")).toBe("Mar 5, 2027");
    expect(dueWords("5 March 2027")).toBe("Mar 5, 2027");
    expect(dueWords("end of March")).toBe("end of March");
  });

  it("groups actions by when they are due", () => {
    const group = (dueOn: string | null, status: "not_started" | "done" = "not_started") => dueGroup({ dueOn, status }, "2027-03-05");
    expect(group("2027-03-04")).toBe("overdue");
    expect(group("2027-03-05")).toBe("soon");
    expect(group("2027-03-19")).toBe("soon");
    expect(group("2027-03-20")).toBe("later");
    expect(group(null)).toBe("no-date");
    expect(group("2027-03-04", "done")).toBe("done");
  });

  it("gives actions without an id one from their place", () => {
    expect(withIds<{ id?: string; title: string }>([{ title: "A" }, { title: "B" }]).map((i) => i.id)).toEqual(["a0", "a1"]);
    expect(withIds([{ id: "x" }])[0].id).toBe("x");
  });

  it("reads only real statuses that were sent", () => {
    const changes = statusChanges({ items: [{ id: "a", status: "done" }, { id: "b" }, { id: "c", status: "late" }, null, { status: "done" }] });
    expect([...changes]).toEqual([["a", "done"]]);
    expect(statusChanges(null).size).toBe(0);
    expect(statusChanges({ items: "x" }).size).toBe(0);
  });

  it("says how far a plan has got only once something has started", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(progressSummary(items, {})).toBe("");
    expect(progressSummary(items, { a: { status: "not_started", doneOn: null } })).toBe("");
    expect(progressSummary(items, { a: { status: "in_progress", doneOn: null } })).toBe("0 of 3 actions done");
    expect(progressSummary(items, { a: { status: "done", doneOn: "2027-03-05" }, gone: { status: "done", doneOn: null } })).toBe("1 of 3 actions done");
    expect(progressSummary([{ id: "a" }, {}], { a: { status: "done", doneOn: null } })).toBe("1 of 1 action done, not counting actions about people on the stakeholder map");
    expect(progressWords({ status: "done", doneOn: "2027-03-05" })).toBe("Done Mar 5, 2027");
    expect(progressWords(undefined)).toBe("");
  });
});
