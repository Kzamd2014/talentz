/**
 * Read a list of people from pasted text or a CSV file. One person per line:
 * an email, optionally followed by a group ("kim@example.com, Sales").
 * A header row like "email,group" is skipped. Pure function; no database.
 */

export const MAX_PEOPLE_PER_IMPORT = 20_000;
export const GROUP_MAX = 60;

export type ParsedPerson = { email: string; group: string | null; line: number };
export type RowProblem = { line: number; text: string; reason: string };
export type ParseResult = {
  people: ParsedPerson[];
  invalid: RowProblem[];
  duplicates: RowProblem[];
  tooMany: boolean;
};

const MAX_EMAIL = 254;
const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

/** Split one CSV line into fields, handling quotes ("Smith, Jo"). */
function splitCsvLine(line: string, separator: string): string[] {
  const fields: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else current += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === separator) {
      fields.push(current);
      current = "";
    } else current += ch;
  }
  fields.push(current);
  return fields.map((f) => f.trim());
}

function pickSeparator(line: string) {
  if (line.includes("\t")) return "\t";
  if (line.includes(";") && !line.includes(",")) return ";";
  return ",";
}

export function parsePeople(input: string): ParseResult {
  const people: ParsedPerson[] = [];
  const invalid: RowProblem[] = [];
  const duplicates: RowProblem[] = [];
  const seen = new Set<string>();
  const lines = input.replace(/^﻿/, "").split(/\r\n|\n|\r/);

  for (const [index, raw] of lines.entries()) {
    const line = index + 1;
    const text = raw.trim();
    if (!text) continue;

    const fields = splitCsvLine(text, pickSeparator(text));
    const emailField = (fields[0] ?? "").replace(/^<|>$/g, "").trim();
    const groupField = (fields[1] ?? "").trim();

    if (index === 0 || people.length + invalid.length + duplicates.length === 0) {
      if (/^e-?mail( address)?$/i.test(emailField)) continue; // header row
    }

    // Length first: the pattern takes very long on a huge value.
    if (emailField.length > MAX_EMAIL || !EMAIL.test(emailField)) {
      invalid.push({ line, text, reason: "not a valid email address" });
      continue;
    }
    if (fields.length > 2 && fields.slice(2).some((f) => f !== "")) {
      invalid.push({ line, text, reason: "too many columns (expected email and an optional group)" });
      continue;
    }
    if (groupField.length > GROUP_MAX) {
      invalid.push({ line, text, reason: `group name is longer than ${GROUP_MAX} characters` });
      continue;
    }

    const email = emailField.toLowerCase();
    if (seen.has(email)) {
      duplicates.push({ line, text, reason: "appears earlier in the list" });
      continue;
    }
    seen.add(email);
    people.push({ email, group: groupField ? groupField.replace(/\s+/g, " ") : null, line });
  }

  const tooMany = people.length > MAX_PEOPLE_PER_IMPORT;
  return { people: people.slice(0, MAX_PEOPLE_PER_IMPORT), invalid, duplicates, tooMany };
}
