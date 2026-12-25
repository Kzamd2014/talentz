import { describe, expect, it } from "vitest";
import { EXAMPLE_PROFILES } from "./examples";
import { byFamily, levelLabel, ROLE_LIMITS, validateProfile } from "./profiles";

const good = { title: " Team  lead ", family: " Operations ", summary: " Runs a team ", competencies: [{ name: " Planning  work ", level: 3, looksLike: " Plans " }] };

describe("validateProfile", () => {
  it("tidies a good profile", () => {
    expect(validateProfile(good)).toEqual({
      ok: true,
      profile: { title: "Team lead", family: "Operations", summary: "Runs a team", competencies: [{ name: "Planning work", level: 3, looksLike: "Plans" }] },
    });
  });

  it("refuses anything that isn't a profile", () => {
    for (const raw of [null, undefined, "x", 3, [], {}]) {
      expect(validateProfile(raw)).toMatchObject({ ok: false, errors: { title: expect.any(String), list: expect.any(String) } });
    }
    expect(validateProfile({ ...good, competencies: [null, "x"] })).toMatchObject({ ok: false, errors: { competencies: { 0: { name: expect.any(String) }, 1: { level: expect.any(String) } } } });
  });

  it("checks lengths, levels, repeats and how many", () => {
    const errors = (over: object) => {
      const r = validateProfile({ ...good, ...over });
      return r.ok ? {} : r.errors;
    };
    expect(errors({ title: "x".repeat(ROLE_LIMITS.title + 1) }).title).toBeTruthy();
    expect(errors({ family: "x".repeat(ROLE_LIMITS.family + 1) }).family).toBeTruthy();
    expect(errors({ summary: "x".repeat(ROLE_LIMITS.summary + 1) }).summary).toBeTruthy();
    for (const level of [0, 6, 2.5, "", null, "two"]) {
      expect(errors({ competencies: [{ name: "A", level }] }).competencies?.[0].level).toBeTruthy();
    }
    expect(errors({ competencies: [{ name: "Planning", level: 1 }, { name: " planning ", level: 2 }] }).competencies).toEqual({ 1: { name: "This competency is already in the role." } });
    const many = Array.from({ length: ROLE_LIMITS.competencies + 1 }, (_, n) => ({ name: `C${n}`, level: 1 }));
    expect(errors({ competencies: many }).list).toMatch(/15/);
    expect(errors({ competencies: many.slice(1) })).toEqual({});
  });
});

it("groups roles by family, ignoring case, with the rest last", () => {
  const roles = [{ title: "A", family: "" }, { title: "B", family: "Sales" }, { title: "C", family: "Ops" }, { title: "D", family: "sales" }];
  expect(byFamily(roles).map((g) => [g.family, g.roles.map((r) => r.title)])).toEqual([["Ops", ["C"]], ["Sales", ["B", "D"]], ["Other roles", ["A"]]]);
});

it("names a level", () => expect(levelLabel(3)).toBe("3, Confident"));

it("has examples that pass the checks, describe every level, and lead to one another", () => {
  const titles = EXAMPLE_PROFILES.map((p) => p.title);
  expect(new Set(titles).size).toBe(titles.length);
  for (const p of EXAMPLE_PROFILES) {
    expect(validateProfile(p).ok, p.title).toBe(true);
    for (const c of p.competencies) expect(c.looksLike, `${p.title}: ${c.name} ${c.level}`).not.toBe("");
    for (const n of p.next) expect(titles).toContain(n);
  }
});
