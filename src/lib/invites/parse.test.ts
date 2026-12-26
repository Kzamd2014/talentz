import { describe, expect, it } from "vitest";
import { MAX_PEOPLE_PER_IMPORT, parsePeople } from "./parse";

describe("parsePeople", () => {
  it("reads pasted emails, one per line, with optional groups", () => {
    const result = parsePeople("kim@example.com\n  Lee@Example.com , Sales \n\nsam@example.com;Ops");
    expect(result.people).toEqual([
      { email: "kim@example.com", group: null, line: 1 },
      { email: "lee@example.com", group: "Sales", line: 2 },
      { email: "sam@example.com", group: "Ops", line: 4 },
    ]);
    expect(result.invalid).toEqual([]);
  });

  it("reads a CSV file with a header, quotes and Windows line endings", () => {
    const csv = '﻿Email,Group\r\n"kim@example.com","Sales, North"\r\nlee@example.com,\r\n';
    const result = parsePeople(csv);
    expect(result.people).toEqual([
      { email: "kim@example.com", group: "Sales, North", line: 2 },
      { email: "lee@example.com", group: null, line: 3 },
    ]);
  });

  it("reports bad rows with their line numbers", () => {
    const result = parsePeople("not-an-email\nkim@example.com,Sales,Extra\nok@example.com");
    expect(result.people.map((p) => p.email)).toEqual(["ok@example.com"]);
    expect(result.invalid).toEqual([
      { line: 1, text: "not-an-email", reason: "not a valid email address" },
      { line: 2, text: "kim@example.com,Sales,Extra", reason: "too many columns (expected email and an optional group)" },
    ]);
  });

  it("reports duplicates, ignoring case", () => {
    const result = parsePeople("kim@example.com\nKIM@example.com");
    expect(result.people).toHaveLength(1);
    expect(result.duplicates).toEqual([{ line: 2, text: "KIM@example.com", reason: "appears earlier in the list" }]);
  });

  it("stops at the import limit and says so", () => {
    const many = Array.from({ length: MAX_PEOPLE_PER_IMPORT + 1 }, (_, i) => `p${i}@example.com`).join("\n");
    const result = parsePeople(many);
    expect(result.tooMany).toBe(true);
    expect(result.people).toHaveLength(MAX_PEOPLE_PER_IMPORT);
  });
});

it("refuses a huge made-up address at once", () => {
  const from = performance.now();
  expect(parsePeople(`x@${".".repeat(60_000)}@`).invalid).toHaveLength(1);
  expect(performance.now() - from).toBeLessThan(1000);
});
