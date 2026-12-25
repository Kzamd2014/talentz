/**
 * Role profiles as a spreadsheet file: one line for each competency of a
 * role, with a header row. The same shape is downloaded and read back in.
 * Pure functions; no database.
 */
import { csvCell } from "@/lib/export/csv";
import { parseCsv } from "@/lib/people/csv";
import { competencyKey, type ProfileInput, ROLE_LEVELS, ROLE_LIMITS, validateProfile } from "./profiles";

export type FileRole = ProfileInput & { next: string[] };
export type RoleFileProblem = { line: number; role: string; reason: string };

/** Bytes. Under the 1 MB that Next.js lets a server action receive, with room for escaping. */
export const MAX_ROLE_FILE_SIZE = 800_000;
const MAX_LINES = ROLE_LIMITS.profiles * ROLE_LIMITS.competencies;
const NO_ROLES = "That file has no roles in it. It needs a header row, then one competency on each line.";
const COLUMNS = ["Role", "Job family", "What the role is for", "Competency", "Level", "What it looks like", "Can lead to"] as const;

export function rolesFile(roles: FileRole[]): string {
  const line = (cells: string[]) => cells.map(csvCell).join(",");
  return [
    line([...COLUMNS]),
    ...roles.flatMap((r) =>
      // The role's own details go on its first line only.
      r.competencies.map((c, n) => line([r.title, r.family, n ? "" : r.summary, c.name, String(c.level), c.looksLike, n ? "" : r.next.join("; ")])),
    ),
  ].join("\r\n") + "\r\n";
}

const HINTS = {
  title: /^(role|job|position)( title| name| profile)?$|^title$/i,
  family: /^(job |role )?family$|^function$|^department$/i,
  summary: /^what the role is for$|^(role |job )?(summary|purpose|description)$/i,
  competency: /^(competency|competence|skill|capability)( name)?$/i,
  level: /^((required |expected |target |competency |proficiency )?level|proficiency)$/i,
  looksLike: /^what it looks like$|^(behaviou?rs?|indicators?|level description|competency description)$/i,
  next: /^can lead to$|^next roles?$|^leads to$/i,
};
type Field = keyof typeof HINTS;

/** Our own download puts a ' before a cell a spreadsheet could run as a formula. Take it off again. */
const plain = (cell: string) => cell.replace(/^'(?=[=+\-@\t\r])/, "");

/** 3, "Confident" or "3, Confident". 0 when it's none of them, which the check then refuses. */
function readLevel(cell: string): number {
  const named = ROLE_LEVELS.find((l) => l.name.toLowerCase() === cell.trim().toLowerCase());
  if (named) return named.level;
  const m = /^([1-5])(?:\.0+)?(?:\s*[,:-].*)?$/.exec(cell.trim());
  return m ? Number(m[1]) : 0;
}

/**
 * Read the file. A role with anything wrong is left out whole, with the line
 * to fix, so no role arrives half complete.
 */
export function readRolesFile(text: unknown): { ok: false; error: string } | { ok: true; roles: FileRole[]; problems: RoleFileProblem[] } {
  if (typeof text !== "string" || !text.trim()) return { ok: false, error: "Choose a CSV file with a header row and one competency on each line." };
  if (new TextEncoder().encode(text).length > MAX_ROLE_FILE_SIZE) return { ok: false, error: "That file is too big." };
  // The database can't hold a NUL character.
  const [header, ...rows] = parseCsv(text.replaceAll("\0", ""));
  if (!header) return { ok: false, error: NO_ROLES };
  if (rows.length > MAX_LINES) return { ok: false, error: `Import up to ${MAX_LINES.toLocaleString("en")} lines at a time.` };
  const at = {} as Record<Field, number>;
  for (const field of Object.keys(HINTS) as Field[]) at[field] = header.findIndex((h, i) => HINTS[field].test(h.trim()) && !Object.values(at).includes(i));
  const missing = [at.title < 0 && "Role", at.competency < 0 && "Competency", at.level < 0 && "Level"].filter(Boolean);
  if (missing.length) return { ok: false, error: `The header row needs a column called ${missing.join(" and one called ")}.` };

  const found = new Map<string, { role: FileRole; lines: number[]; next: Set<string> }>();
  const problems: RoleFileProblem[] = [];
  for (const [n, row] of rows.entries()) {
    if (row.every((c) => !c.trim())) continue;
    const cell = (f: Field) => (at[f] < 0 ? "" : plain(row[at[f]] ?? ""));
    const title = cell("title").replace(/\s+/g, " ").trim();
    if (!title) {
      problems.push({ line: n + 2, role: "", reason: "This line has no role." });
      continue;
    }
    const key = competencyKey(title);
    const entry = found.get(key) ?? { role: { title, family: "", summary: "", competencies: [], next: [] }, lines: [], next: new Set<string>() };
    found.set(key, entry);
    const { role } = entry;
    role.family ||= cell("family");
    role.summary ||= cell("summary");
    for (const next of cell("next").split(";").map((s) => s.replace(/\s+/g, " ").trim())) {
      // One past the limit is enough to refuse the role.
      if (role.next.length > ROLE_LIMITS.next) break;
      const nextKey = competencyKey(next);
      if (!next || entry.next.has(nextKey)) continue;
      entry.next.add(nextKey);
      role.next.push(next);
    }
    role.competencies.push({ name: cell("competency"), level: readLevel(cell("level")), looksLike: cell("looksLike") });
    entry.lines.push(n + 2);
  }

  const roles: FileRole[] = [];
  for (const { role, lines } of found.values()) {
    const checked = validateProfile(role);
    if (checked.ok && role.next.length <= ROLE_LIMITS.next) {
      roles.push({ ...checked.profile, next: role.next });
      continue;
    }
    const e = checked.ok ? {} : checked.errors;
    const title = role.title.slice(0, ROLE_LIMITS.title);
    for (const [field, reason] of [["title", e.title], ["family", e.family], ["purpose", e.summary]] as const) {
      if (reason) problems.push({ line: lines[0], role: title, reason: `The ${field}: ${reason}` });
    }
    if (e.list) problems.push({ line: lines[0], role: title, reason: e.list });
    if (role.next.length > ROLE_LIMITS.next) problems.push({ line: lines[0], role: title, reason: `A role can lead to up to ${ROLE_LIMITS.next} others.` });
    for (const [n, c] of Object.entries(e.competencies ?? {})) {
      const reasons = [c.name, c.level && "The level needs to be a whole number from 1 to 5.", c.looksLike && `What it looks like: ${c.looksLike}`];
      problems.push({ line: lines[Number(n)], role: title, reason: reasons.filter(Boolean).join(" ") });
    }
  }
  if (!roles.length && !problems.length) return { ok: false, error: NO_ROLES };
  return { ok: true, roles, problems: problems.sort((a, b) => a.line - b.line) };
}
