/**
 * From directory entries to the rows the people import uses (Release 6).
 * Pure functions; no database. Only the chosen departments come through.
 */
import { type ImportRow, MAX_IMPORT_ROWS } from "@/lib/people/csv";
import { PEOPLE_LIMITS, validatePerson } from "@/lib/people/validate";
import type { DirectoryEntry } from "./read";

/** Stands for people whose directory entry has no department. */
export const NO_DEPARTMENT = "";

export type Department = { name: string; people: number };
export type DirectoryRow = ImportRow & { directoryId: string; unclear: boolean };
/** An entry in a chosen department that can't be brought in, named as the directory names it. */
export type DirectoryProblem = { who: string; reason: string };

const key = (name: string | null) => (name ?? NO_DEPARTMENT).replace(/\s+/g, " ").trim().toLowerCase();

/** The departments in the directory by name, then the people without one. */
export function listDepartments(entries: DirectoryEntry[]): Department[] {
  const found = new Map<string, Department>();
  for (const e of entries) {
    const known = found.get(key(e.department));
    if (known) known.people++;
    else found.set(key(e.department), { name: e.department ?? NO_DEPARTMENT, people: 1 });
  }
  return [...found.values()].sort((a, b) => (a.name === NO_DEPARTMENT ? 1 : b.name === NO_DEPARTMENT ? -1 : a.name.localeCompare(b.name)));
}

export type ChosenRows =
  | { ok: true; rows: DirectoryRow[]; problems: DirectoryProblem[]; /** Everyone in the chosen departments, usable or not. */ chosenIds: Set<string>; /** Chosen departments the directory no longer has. */ gone: string[] }
  | { ok: false; people: number };

export function chooseRows(entries: DirectoryEntry[], departments: string[]): ChosenRows {
  // One spelling per department, so "wards" and "Wards" make one team.
  const names = new Map(departments.map((d) => [key(d), d]));
  const chosen = entries.filter((e) => names.has(key(e.department)));
  if (chosen.length > MAX_IMPORT_ROWS) return { ok: false, people: chosen.length };
  const there = new Set(entries.map((e) => key(e.department)));
  const rows: DirectoryRow[] = [];
  const problems: DirectoryProblem[] = [];
  const emails = new Set<string>();
  for (const [index, e] of chosen.entries()) {
    const skip = (reason: string) => problems.push({ who: e.name || e.email || "Someone without a name", reason });
    if (!e.email) {
      skip("The directory has no email address for them.");
      continue;
    }
    const checked = validatePerson({ name: e.name, email: e.email, jobTitle: e.jobTitle, location: e.location });
    if (!checked.ok) {
      skip(Object.values(checked.errors).join(" "));
      continue;
    }
    const teamName = names.get(key(e.department)) || null;
    if (teamName && teamName.length > PEOPLE_LIMITS.teamName) {
      skip(`The department name is longer than ${PEOPLE_LIMITS.teamName} characters.`);
      continue;
    }
    if (emails.has(checked.person.email)) {
      skip("Someone else in the directory has the same email address.");
      continue;
    }
    emails.add(checked.person.email);
    rows.push({
      line: index + 1,
      directoryId: e.directoryId,
      unclear: e.unclear,
      name: checked.person.name,
      email: checked.person.email,
      teamName,
      jobTitle: checked.person.jobTitle,
      location: checked.person.location,
      managerEmail: e.managerEmail,
      fairness: {},
    });
  }
  return { ok: true, rows, problems, chosenIds: new Set(chosen.map((e) => e.directoryId)), gone: departments.filter((d) => !there.has(key(d))) };
}
