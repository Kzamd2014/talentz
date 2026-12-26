import { describe, expect, it } from "vitest";
import type { DirectoryEntry } from "./read";
import { chooseRows, listDepartments, NO_DEPARTMENT } from "./rows";

const entry = (id: string, over: Partial<DirectoryEntry> = {}): DirectoryEntry => ({
  directoryId: id,
  name: `Person ${id}`,
  email: `${id}@example.test`,
  department: "Wards",
  jobTitle: "Nurse",
  location: "Leeds",
  managerEmail: null,
  unclear: false,
  ...over,
});

describe("departments", () => {
  it("counts people in each, ignoring capitals and spacing, with nobody's department last", () => {
    const list = listDepartments([entry("a"), entry("b", { department: " wards " }), entry("c", { department: "Finance" }), entry("d", { department: null })]);
    expect(list).toEqual([
      { name: "Finance", people: 1 },
      { name: "Wards", people: 2 },
      { name: NO_DEPARTMENT, people: 1 },
    ]);
  });
});

describe("choosing rows", () => {
  it("keeps only the chosen departments and says nothing about anyone else", () => {
    const chosen = chooseRows([entry("a", { department: "wards" }), entry("b", { department: "Finance" }), entry("c", { department: null })], ["Wards"]);
    if (!chosen.ok) throw new Error();
    expect(chosen.rows.map((r) => [r.directoryId, r.teamName])).toEqual([["a", "Wards"]]);
    expect(chosen.problems).toEqual([]);
    expect(chosen.gone).toEqual([]);
  });

  it("brings in people without a department when that is chosen, with no team", () => {
    const chosen = chooseRows([entry("c", { department: null })], [NO_DEPARTMENT]);
    if (!chosen.ok) throw new Error();
    expect(chosen.rows[0]).toMatchObject({ directoryId: "c", teamName: null });
  });

  it("lists entries that can't be used, and departments that are no longer there", () => {
    const chosen = chooseRows(
      [
        entry("a"),
        entry("b", { email: "a@example.test" }),
        entry("c", { email: null }),
        entry("d", { jobTitle: "x".repeat(101) }),
        entry("e", { name: "", email: "e@example.test" }),
      ],
      ["Wards", "Closed ward"],
    );
    if (!chosen.ok) throw new Error();
    expect(chosen.rows.map((r) => r.directoryId)).toEqual(["a"]);
    expect(chosen.problems.map((p) => p.who)).toEqual(["Person b", "Person c", "Person d", "e@example.test"]);
    expect(chosen.problems[1].reason).toMatch(/no email address/i);
    expect(chosen.gone).toEqual(["Closed ward"]);
  });

  it("asks for fewer departments past the import's limit", () => {
    const many = Array.from({ length: 20_001 }, (_, i) => entry(`p${i}`));
    expect(chooseRows(many, ["Wards"])).toEqual({ ok: false, people: 20_001 });
    expect(chooseRows(many.slice(1), ["Wards"]).ok).toBe(true);
  });
});
