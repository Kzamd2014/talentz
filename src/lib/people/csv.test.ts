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
      managerEmail: 1,
    });
    expect(guessColumns(["Full name", "E-mail"])).toEqual({ name: 0, email: 1, team: null, jobTitle: null, managerEmail: null });
  });
});

describe("readColumnMap", () => {
  it("accepts column numbers within the header, or blank for none", () => {
    expect(readColumnMap({ name: "0", email: "1", team: "", jobTitle: undefined, managerEmail: "2" }, 3)).toEqual({
      name: 0,
      email: 1,
      team: null,
      jobTitle: null,
      managerEmail: 2,
    });
    expect(readColumnMap({ name: "3", email: "1" }, 3)).toBeNull();
    expect(readColumnMap({ name: "x", email: "1" }, 3)).toBeNull();
  });
});

describe("readImportRows", () => {
  const map = { name: 0, email: 1, team: 2, jobTitle: 3, managerEmail: 4 };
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
      { line: 2, name: "Kim Lee", email: "kim@a.test", teamName: "Sales", jobTitle: "Lead", managerEmail: "sam@a.test" },
      { line: 8, name: "Ash", email: "ash@a.test", teamName: null, jobTitle: null, managerEmail: null },
    ]);
    expect(problems.map((p) => p.line)).toEqual([3, 4, 6, 7]);
    expect(problems[2].reason).toMatch(/earlier in the file/);
  });
});
