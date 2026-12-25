import { describe, expect, it } from "vitest";
import { EXAMPLE_PROFILES } from "./examples";
import { type FileRole, readRolesFile, rolesFile } from "./file";
import { ROLE_LIMITS } from "./profiles";

const read = (text: string) => {
  const r = readRolesFile(text);
  if (!r.ok) throw new Error(r.error);
  return r;
};

describe("role files", () => {
  it("come back as they went out", () => {
    expect(read(rolesFile(EXAMPLE_PROFILES))).toEqual({ ok: true, roles: EXAMPLE_PROFILES, problems: [] });
  });

  it("keep commas, quotes, line breaks and formula-like text, but never as a formula", () => {
    const role: FileRole = { title: "=HYPERLINK(1)", family: "+Ops", summary: 'Says "hi",\nthen goes', competencies: [{ name: "-Planning", level: 2, looksLike: "@home" }], next: [] };
    const text = rolesFile([role]);
    expect(text).toContain(`"'=HYPERLINK(1)"`);
    expect(text).not.toMatch(/(^|,)"?[=+@-]/m);
    expect(read(text).roles).toEqual([role]);
  });

  it("reads other column names, separators and ways to write a level", () => {
    const r = read("Job title;Skill;Proficiency\nLead;Planning;Confident\nLEAD;Money;2, Building\nLead;People;4.0\n\n");
    expect(r.roles).toEqual([{ title: "Lead", family: "", summary: "", next: [], competencies: [{ name: "Planning", level: 3, looksLike: "" }, { name: "Money", level: 2, looksLike: "" }, { name: "People", level: 4, looksLike: "" }] }]);
  });

  it("leaves out a whole role when one line is wrong, and says which", () => {
    const r = read("Role,Competency,Level\nGood,A,1\nBad,A,1\nBad,B,9\nBad,a,2\n,C,1\n");
    expect(r.roles.map((x) => x.title)).toEqual(["Good"]);
    expect(r.problems).toEqual([
      { line: 4, role: "Bad", reason: "The level needs to be a whole number from 1 to 5." },
      { line: 5, role: "Bad", reason: "This competency is already in the role." },
      { line: 6, role: "", reason: "This line has no role." },
    ]);
    const many = Array.from({ length: ROLE_LIMITS.next + 1 }, (_, n) => `R${n}`).join("; ");
    expect(read(`Role,Competency,Level,Next role\nA,B,1,${many}`).problems[0].reason).toMatch(/up to 10/);
    expect(read(`Role,Competency,Level\n${"x".repeat(200)},B,1`).problems[0]).toMatchObject({ line: 2, reason: "The title: Keep this to 120 characters." });
  });

  it("stays quick with thousands of next roles in one cell, and drops characters a database can't hold", () => {
    const started = performance.now();
    const r = read(`Role,Competency,Level,Next role\nA\0,B,1,\nC,B,1,${Array.from({ length: 100_000 }, (_, n) => n).join(";")}`);
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(r.roles.map((x) => x.title)).toEqual(["A"]);
    expect(r.problems).toMatchObject([{ role: "C" }]);
  });

  it("refuses what isn't a role file", () => {
    for (const bad of [null, 3, "", "  ", "Role,Competency,Level", '""', "x".repeat(800_001), "é".repeat(400_001), `Role,Competency,Level${"\na,b,1".repeat(4501)}`]) expect(readRolesFile(bad).ok).toBe(false);
    expect(readRolesFile("Name,Email\nKim,k@x.test")).toEqual({ ok: false, error: "The header row needs a column called Role and one called Competency and one called Level." });
  });
});
