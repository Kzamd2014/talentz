import { describe, expect, it } from "vitest";
import { guessColumns, parseCsv, readColumnMap, readImportRows } from "./csv";

describe("parseCsv", () => {
  it("reads quotes, doubled quotes, line breaks in quotes and Windows line endings", () => {
    expect(parseCsv('\uFEFFName,Email\r\n"Lee, Kim",kim@a.test\r\n"Pat ""PJ"" Ng","pat@a.test"\n')).toEqual([
      ["Name", "Email"],
      ["Lee, Kim", "kim@a.test"],
      ['Pat "PJ" Ng', "pat@a.test"],
    ]);
    expect(parseCsv('a,b\n"line\nbreak",x')).toEqual([["a", "b"], ["line\nbreak", "x"]]);
  });

  it("finds semicolon and tab separators from the header", () => {
    expect(parseCsv("Name;Email\nKim;kim@a.test")).toEqual([["Name", "Email"], ["Kim", "kim@a.test"]]);
    expect(parseCsv("Name\tEmail\nKim, Lee\tkim@a.test")).toEqual([["Name", "Email"], ["Kim, Lee", "kim@a.test"]]);
  });
});

describe("guessColumns", () => {
  it("matches common HR export headers, and doesn't take the manager's email for the person's", () => {
    expect(guessColumns(["Employee Name", "Manager Email", "Work Email", "Department", "Job Title"])).toEqual({
      name: 0,
      email: 2,
      team: 3,
      jobTitle: 4,
      level: null,
      location: null,
      managerEmail: 1,
    });
    expect(guessColumns(["Full name", "E-mail"])).toEqual({ name: 0, email: 1, team: null, jobTitle: null, level: null, location: null, managerEmail: null });
    expect(guessColumns(["Name", "Email", "Grade", "Office"])).toMatchObject({ level: 2, location: 3 });
  });
});

describe("readColumnMap", () => {
  it("accepts column numbers within the header, or blank for none", () => {
    expect(readColumnMap({ name: "0", email: "1", team: "", jobTitle: undefined, managerEmail: "2" }, 3)).toEqual({
      name: 0,
      email: 1,
      team: null,
      jobTitle: null,
      level: null,
      location: null,
      managerEmail: 2,
    });
    expect(readColumnMap({ name: "3", email: "1" }, 3)).toBeNull();
    expect(readColumnMap({ name: "x", email: "1" }, 3)).toBeNull();
  });
});

describe("readImportRows", () => {
  const map = { name: 0, email: 1, team: 2, jobTitle: 3, level: null, location: null, managerEmail: 4 };
  it("reports bad rows by line (the header is line 1) and keeps the rest", () => {
    const rows = parseCsv(
      [
        "Name,Email,Team,Title,Manager",
        "Kim Lee, KIM@a.test ,Sales,Lead,sam@a.test",
        ",nobody@a.test,,,",
        "Pat,not-an-email,,,",
        "",
        "Kim Again,kim@a.test,,,",
        "Jo,jo@a.test,,,bad manager",
        "Ash,ash@a.test,,,",
      ].join("\n"),
    );
    const { people, problems } = readImportRows(rows, map);
    expect(people).toEqual([
      { line: 2, name: "Kim Lee", email: "kim@a.test", teamName: "Sales", jobTitle: "Lead", managerEmail: "sam@a.test", fairness: {} },
      { line: 8, name: "Ash", email: "ash@a.test", teamName: null, jobTitle: null, managerEmail: null, fairness: {} },
    ]);
    expect(problems.map((p) => p.line)).toEqual([3, 4, 6, 7]);
    expect(problems[2].reason).toMatch(/earlier in the file/);
  });
});

describe("level, location and fairness columns", () => {
  const fields = [{ id: "f1", name: "Age band", choices: ["Under 30", "30 to 49", "50 and over"], column: 4 }];
  const map = { name: 0, email: 1, team: null, jobTitle: null, level: 2, location: 3, managerEmail: null };
  it("reads them, matches choices whatever the case, and reports values that aren't a choice", () => {
    const rows = parseCsv(["Name,Email,Level,Location,Age", "Kim,kim@a.test,Manager,Leeds,under 30", "Jo,jo@a.test,,,", "Ash,ash@a.test,,,Teen"].join("\n"));
    const { people, problems } = readImportRows(rows, map, fields);
    expect(people).toEqual([
      { line: 2, name: "Kim", email: "kim@a.test", teamName: null, jobTitle: null, level: "Manager", location: "Leeds", managerEmail: null, fairness: { f1: "Under 30" } },
      { line: 3, name: "Jo", email: "jo@a.test", teamName: null, jobTitle: null, level: null, location: null, managerEmail: null, fairness: {} },
    ]);
    expect(problems).toEqual([{ line: 4, reason: '"Teen" isn\'t one of the choices for Age band.' }]);
  });

  it("leaves level and location out when the file has no such column", () => {
    const rows = parseCsv(["Name,Email", "Kim,kim@a.test"].join("\n"));
    const [kim] = readImportRows(rows, { ...map, level: null, location: null }).people;
    expect("level" in kim).toBe(false);
    expect("location" in kim).toBe(false);
  });
});

it("refuses a manager's huge made-up address at once", () => {
  const from = performance.now();
  const map = { ...guessColumns(["name", "email", "manager"]), name: 0, email: 1, managerEmail: 2 };
  expect(readImportRows([["name", "email", "manager"], ["Kim", "kim@acme.test", `x@${".".repeat(60_000)}@`]], map).problems).toHaveLength(1);
  expect(performance.now() - from).toBeLessThan(1000);
});
