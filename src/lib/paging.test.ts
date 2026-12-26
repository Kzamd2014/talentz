import { describe, expect, it } from "vitest";
import { pageAddress, pageOf } from "./paging";

const people = Array.from({ length: 250 }, (_, i) => ({ name: `Person ${i + 1}`, team: i % 2 ? "Wards" : null, email: `hidden${i + 1}@acme.test` }));
const page = (query: Record<string, string | string[]>) => pageOf(people, query, 100, (p) => [p.name, p.team]);

describe("pageOf", () => {
  it("cuts a list into pages", () => {
    expect(page({})).toMatchObject({ page: 1, pages: 3, matches: 250, total: 250, asked: false });
    expect(page({ page: "3" }).rows.map((p) => p.name)).toEqual(people.slice(200).map((p) => p.name));
  });
  it("keeps a made-up page number inside the list", () => {
    for (const bad of ["0", "-4", "2.5", "x", "", "1e999"]) expect(page({ page: bad }).page).toBe(1);
    expect(page({ page: "99" }).page).toBe(3);
    expect(page({ page: ["2", "3"] }).page).toBe(1);
  });
  it("finds every word, in any order, whatever the case or accents", () => {
    expect(page({ find: "  WARDS person 12 " }).rows.map((p) => p.name)).toContain("Person 12");
    expect(pageOf([{ n: "Zoë Müller" }], { find: "muller zoe" }, 10, (r) => [r.n]).matches).toBe(1);
    expect(page({ find: "nobody" })).toMatchObject({ rows: [], matches: 0, pages: 1, total: 250, asked: true });
  });
  it("looks only through the text it is given", () => {
    expect(page({ find: "hidden7@acme.test" }).matches).toBe(0);
  });
});

it("leaves empty values out of an address", () => {
  expect(pageAddress("/p", { team: null, find: "", page: "2" })).toBe("/p?page=2");
  expect(pageAddress("/p", { find: "" })).toBe("/p");
});
