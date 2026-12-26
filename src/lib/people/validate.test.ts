import { describe, expect, it } from "vitest";
import { parseGroupTags, parsePeopleList, validatePerson, validateTeam } from "./validate";

describe("validatePerson", () => {
  it("tidies a good entry", () => {
    expect(validatePerson({ name: "  Kim   Lee ", email: " Kim@Example.COM ", jobTitle: " Sales lead " })).toEqual({
      ok: true,
      person: { name: "Kim Lee", email: "kim@example.com", jobTitle: "Sales lead" },
    });
    expect(validatePerson({ name: "Kim", email: "kim@example.com", jobTitle: "" })).toMatchObject({ person: { jobTitle: null } });
  });

  it("says what to fix, per field", () => {
    const result = validatePerson({ name: "", email: "nope", jobTitle: "x".repeat(101) });
    expect(result).toEqual({
      ok: false,
      errors: { name: "Enter their name.", email: "Enter a valid work email address.", jobTitle: "Keep the job title to 100 characters." },
    });
  });
});

describe("validateTeam", () => {
  it("reads group tags as a comma-separated list, dropping repeats", () => {
    expect(parseGroupTags("Sales, sales ,  North  Region,,\nOps")).toEqual(["Sales", "North Region", "Ops"]);
    expect(validateTeam({ name: " Sales team ", groupTags: "Sales, Sales East" })).toEqual({
      ok: true,
      team: { name: "Sales team", groupTags: ["Sales", "Sales East"] },
    });
  });

  it("needs a name and short tags", () => {
    expect(validateTeam({ name: "", groupTags: "x".repeat(61) })).toMatchObject({
      ok: false,
      errors: { name: "Enter a team name.", groupTags: expect.stringContaining("longer than 60") },
    });
  });
});

describe("parsePeopleList", () => {
  it("reads name, email, team and job title, skipping a header row", () => {
    const pasted = ["Name,Email,Team,Job title", "Kim Lee, kim@example.com, Sales, Account lead", '"Ng, Pat"\tpat@example.com\t\t', "Jo,jo@example.com"].join(
      "\n",
    );
    expect(parsePeopleList(pasted)).toEqual({
      people: [
        { name: "Kim Lee", email: "kim@example.com", teamName: "Sales", jobTitle: "Account lead", line: 2 },
        { name: "Ng, Pat", email: "pat@example.com", teamName: null, jobTitle: null, line: 3 },
        { name: "Jo", email: "jo@example.com", teamName: null, jobTitle: null, line: 4 },
      ],
      problems: [],
      tooMany: false,
    });
  });

  it("reports bad rows by line and keeps the good ones", () => {
    const pasted = ["Kim, kim@example.com", "", "no email here", ", sam@example.com", "Kim again, KIM@example.com", "Al, al@example.com, Ops, Lead, extra"].join("\n");
    const { people, problems } = parsePeopleList(pasted);
    expect(people.map((p) => p.email)).toEqual(["kim@example.com"]);
    expect(problems.map((p) => [p.line, p.reason])).toEqual([
      [3, "needs a valid work email address"],
      [4, "needs their name"],
      [5, "this email appears earlier in the list"],
      [6, "too many columns (expected name, email, team, job title)"],
    ]);
  });
});

it("refuses a huge made-up address at once", () => {
  const from = performance.now();
  expect(validatePerson({ name: "Kim", email: `x@${".".repeat(60_000)}@` }).ok).toBe(false);
  expect(performance.now() - from).toBeLessThan(1000);
});
