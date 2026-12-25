import { describe, expect, it } from "vitest";
import { plainDay, taskFile } from "./file";

describe("plainDay", () => {
  it("reads a whole date that can only mean one day", () => {
    for (const text of ["2027-03-01", "1 March 2027", "Mar 1, 2027", "March 1 2027", "1 mar 2027", "1st March 2027", " Sept 5, 2027 "]) {
      expect(plainDay(text), text).toBe(text.includes("Sept") ? "2027-09-05" : "2027-03-01");
    }
  });
  it("leaves phrases, half dates and dates that could be two days alone", () => {
    for (const text of ["end of March", "Before Mar 1, 2027", "March 2027", "1 March", "3/4/2027", "2027-02-30", "31 Feb 2027", "1 Marchember 2027", "", undefined]) {
      expect(plainDay(text), String(text)).toBeNull();
    }
  });
});

describe("taskFile", () => {
  const task = { title: "Agree priorities", detail: "Scored 2.10.", owner: "Kim", due: "1 March 2027" };

  it("writes Asana's columns, with the name first and US dates", () => {
    expect(taskFile("asana", [task])).toBe(
      '"Name","Description","Assignee","Due Date"\r\n"Agree priorities","Scored 2.10.\n\nWho: Kim","","03/01/2027"\r\n',
    );
  });
  it("writes Jira's columns, with year-first dates", () => {
    expect(taskFile("jira", [task])).toBe(
      '"Summary","Description","Assignee","Due date"\r\n"Agree priorities","Scored 2.10.\n\nWho: Kim","","2027-03-01"\r\n',
    );
  });
  it("puts a change plan's stage in a section for Asana and a label for Jira", () => {
    const staged = [{ title: "Brief managers", stage: "Launch" }];
    expect(taskFile("asana", staged)).toBe('"Name","Description","Section","Assignee","Due Date"\r\n"Brief managers","","Launch","",""\r\n');
    expect(taskFile("jira", staged)).toBe('"Summary","Description","Assignee","Due date","Labels"\r\n"Brief managers","","","","Launch"\r\n');
  });
  it("assigns only when the owner is an email address", () => {
    expect(taskFile("asana", [{ title: "A", owner: "kim@example.com" }])).toContain('"A","","kim@example.com",""');
    expect(taskFile("asana", [{ title: "A", owner: "Kim (kim@example.com)" }])).toContain('"A","Who: Kim (kim@example.com)","",""');
  });
  it("keeps a phrase for the date in the description, so it can't spoil the date column", () => {
    expect(taskFile("jira", [{ title: "A", due: "end of March" }])).toContain('"A","By when: end of March","",""');
  });
  it("keeps a title on one line", () => {
    expect(taskFile("jira", [{ title: "Two\r\nlines" }])).toContain('"Two lines"');
  });
  it("never writes a cell a spreadsheet would run", () => {
    const file = taskFile("asana", [{ title: '=HYPERLINK("x")', detail: "@SUM(A1)", owner: "+a@b.co", stage: "-1" }]);
    expect(file).toContain(`"'=HYPERLINK(""x"")","'@SUM(A1)","'-1","'+a@b.co",""`);
  });
});
