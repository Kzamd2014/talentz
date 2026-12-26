/**
 * Reading a people file exported from an HR system (Release 4, task 2).
 * Pure functions; no database. The file is a CSV (comma, semicolon or tab
 * separated) with a header row. The practitioner matches its columns to
 * Talentz fields; guessColumns suggests a match from the header names.
 */
import { PEOPLE_LIMITS, validatePerson } from "./validate";

export const IMPORT_FIELDS = ["name", "email", "team", "jobTitle", "level", "location", "managerEmail"] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
/** Column index for each field, or null when the file has no such column. */
export type ColumnMap = Record<ImportField, number | null>;

export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  name: "Name",
  email: "Work email",
  team: "Team",
  jobTitle: "Job title",
  level: "Level",
  location: "Location",
  managerEmail: "Manager's email",
};

export const MAX_IMPORT_ROWS = 20_000;
/** Under the size limit for requests in next.config.ts. */
export const MAX_IMPORT_BYTES = 3_500_000;

/** Split CSV text into rows of fields. Handles quotes, doubled quotes and line breaks inside quotes. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r\n|\n|\r/, 1)[0] ?? "";
  const separator = firstLine.includes("\t") ? "\t" : firstLine.includes(";") && !firstLine.includes(",") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field.trim() === "") {
      field = "";
      quoted = true;
    } else if (ch === separator) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows;
}

const HEADER_HINTS: Record<ImportField, RegExp> = {
  managerEmail: /(manager|supervisor|line ?manager|reports? to).*(e-?mail)|^(manager|supervisor|reports? to)$/i,
  email: /^(work |business |primary )?e-?mail( address)?$|^email/i,
  name: /^(full |display |employee |preferred )?name$/i,
  team: /^(team|department|dept|group|unit|business unit|function)( name)?$/i,
  jobTitle: /^(job |position |role )?(title|position|role)$/i,
  level: /^(job |career )?(level|grade)$/i,
  location: /^(work )?(location|office|site|city)$/i,
};

/** Suggest which column holds each field, from the header names. */
export function guessColumns(header: string[]): ColumnMap {
  const map: ColumnMap = { name: null, email: null, team: null, jobTitle: null, level: null, location: null, managerEmail: null };
  const used = new Set<number>();
  // Manager's email first, so "Manager email" isn't taken as the person's email.
  for (const field of ["managerEmail", "email", "name", "team", "jobTitle", "level", "location"] as const) {
    const index = header.findIndex((h, i) => !used.has(i) && h.length <= 200 && HEADER_HINTS[field].test(h.trim()));
    if (index >= 0) {
      map[field] = index;
      used.add(index);
    }
  }
  return map;
}

/** Read a column map sent from the form: a field may point at any column of the header, or none. */
export function readColumnMap(raw: Partial<Record<ImportField, unknown>>, columns: number): ColumnMap | null {
  const map = {} as ColumnMap;
  for (const field of IMPORT_FIELDS) {
    const value = raw[field];
    if (value === "" || value === undefined || value === null) map[field] = null;
    else {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 0 || n >= columns) return null;
      map[field] = n;
    }
  }
  return map;
}

export type ImportRow = {
  /** Line in the file, counting the header as line 1. */
  line: number;
  name: string;
  email: string;
  teamName: string | null;
  jobTitle: string | null;
  /** Left out when the file has no level or location column: what is there stays. */
  level?: string | null;
  location?: string | null;
  managerEmail: string | null;
  /** Fairness field id to one of its choices, for the fields matched to a column. Blank cells are left out. */
  fairness: Record<string, string>;
};

/** An owner-made fairness field matched to a column of the file (or not). */
export type FairnessColumn = { id: string; name: string; choices: string[]; column: number | null };
export type ImportProblem = { line: number; reason: string };

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

/**
 * Check each row of the file against the column map. Bad rows are reported
 * by line and left out; nothing else is changed.
 */
export function readImportRows(rows: string[][], map: ColumnMap, fairness: FairnessColumn[] = []) {
  const people: ImportRow[] = [];
  const problems: ImportProblem[] = [];
  const seen = new Set<string>();
  const cell = (row: string[], index: number | null) => (index === null ? "" : (row[index] ?? ""));
  for (const [index, row] of rows.entries()) {
    if (index === 0) continue; // header
    const line = index + 1;
    if (row.every((f) => f.trim() === "")) continue;
    const checked = validatePerson({
      name: cell(row, map.name),
      email: cell(row, map.email).replace(/^<|>$/g, ""),
      jobTitle: cell(row, map.jobTitle),
      level: map.level === null ? undefined : cell(row, map.level),
      location: map.location === null ? undefined : cell(row, map.location),
    });
    if (!checked.ok) {
      problems.push({ line, reason: Object.values(checked.errors).join(" ") });
      continue;
    }
    const teamName = squash(cell(row, map.team));
    if (teamName.length > PEOPLE_LIMITS.teamName) {
      problems.push({ line, reason: `The team name is longer than ${PEOPLE_LIMITS.teamName} characters.` });
      continue;
    }
    const managerEmail = cell(row, map.managerEmail).trim().toLowerCase();
    if (managerEmail && (managerEmail.length > PEOPLE_LIMITS.email || !EMAIL.test(managerEmail))) {
      problems.push({ line, reason: "The manager's email isn't a valid email address." });
      continue;
    }
    const values: Record<string, string> = {};
    let bad = "";
    for (const f of fairness) {
      const typed = squash(cell(row, f.column));
      if (f.column === null || !typed) continue;
      const choice = f.choices.find((c) => c.toLowerCase() === typed.toLowerCase());
      if (!choice) {
        bad = `"${typed.slice(0, 40)}" isn't one of the choices for ${f.name}.`;
        break;
      }
      values[f.id] = choice;
    }
    if (bad) {
      problems.push({ line, reason: bad });
      continue;
    }
    if (seen.has(checked.person.email)) {
      problems.push({ line, reason: "This email appears earlier in the file." });
      continue;
    }
    seen.add(checked.person.email);
    people.push({
      line,
      name: checked.person.name,
      email: checked.person.email,
      jobTitle: checked.person.jobTitle,
      ...("level" in checked.person ? { level: checked.person.level } : {}),
      ...("location" in checked.person ? { location: checked.person.location } : {}),
      teamName: teamName || null,
      managerEmail: managerEmail || null,
      fairness: values,
    });
  }
  return { people, problems };
}
