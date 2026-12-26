/**
 * Checks for people and teams, and the reader for a pasted people list.
 * Pure functions; no database.
 */
import { GROUP_MAX } from "@/lib/invites/parse";

export const PEOPLE_LIMITS = { name: 100, email: 254, jobTitle: 100, level: 60, location: 60, teamName: 60, groupTag: GROUP_MAX, groupTags: 50 } as const;
export const MAX_PEOPLE_PER_PASTE = 2000;

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const str = (v: unknown) => (typeof v === "string" ? v : "");

export type PersonInput = { name: string; email: string; teamName: string | null; jobTitle: string | null };
export type PersonField = "name" | "email" | "team" | "jobTitle" | "level" | "location";
export type FieldErrors<F extends string> = Partial<Record<F, string>>;

/** Level and location are left out (undefined) when not given, so they stay as they are. */
type PersonRaw = { name?: unknown; email?: unknown; jobTitle?: unknown; level?: unknown; location?: unknown };

/** One person typed into the form. `team` is a team id or "" for no team. */
export function validatePerson(raw: PersonRaw) {
  const checked = validatePersonEdit(raw, false);
  if (!checked.ok) return checked;
  return { ok: true as const, person: { ...checked.person, name: checked.person.name!, email: checked.person.email! } };
}

/**
 * An edit. With `keepBlank` (pseudonymous mode, where the form can't show the
 * current name and email), a blank name or email means "keep what is there" and comes back as null.
 */
export function validatePersonEdit(raw: PersonRaw, keepBlank: boolean) {
  const errors: FieldErrors<PersonField> = {};
  const name = squash(str(raw.name));
  const email = str(raw.email).trim().toLowerCase();
  const jobTitle = squash(str(raw.jobTitle));
  if (!name && !keepBlank) errors.name = "Enter their name.";
  else if (name.length > PEOPLE_LIMITS.name) errors.name = `Keep the name to ${PEOPLE_LIMITS.name} characters.`;
  if (email || !keepBlank) {
    // Length first: the pattern takes very long on a huge value.
    if (email.length > PEOPLE_LIMITS.email || !EMAIL.test(email)) errors.email = "Enter a valid work email address.";
  }
  if (jobTitle.length > PEOPLE_LIMITS.jobTitle) errors.jobTitle = `Keep the job title to ${PEOPLE_LIMITS.jobTitle} characters.`;
  const level = raw.level === undefined ? undefined : squash(str(raw.level));
  const location = raw.location === undefined ? undefined : squash(str(raw.location));
  if (level && level.length > PEOPLE_LIMITS.level) errors.level = `Keep the level to ${PEOPLE_LIMITS.level} characters.`;
  if (location && location.length > PEOPLE_LIMITS.location) errors.location = `Keep the location to ${PEOPLE_LIMITS.location} characters.`;
  if (Object.keys(errors).length) return { ok: false as const, errors };
  const extra = {
    ...(level === undefined ? {} : { level: level || null }),
    ...(location === undefined ? {} : { location: location || null }),
  };
  return { ok: true as const, person: { name: name || null, email: email || null, jobTitle: jobTitle || null, ...extra } };
}

export type TeamField = "name" | "groupTags";

/** Group tags typed as a comma-separated list. Duplicates (ignoring case) are dropped. */
export function parseGroupTags(raw: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of raw.split(/[,\n]/)) {
    const tag = squash(part);
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    tags.push(tag);
  }
  return tags;
}

export function validateTeam(raw: { name?: unknown; groupTags?: unknown }) {
  const errors: FieldErrors<TeamField> = {};
  const name = squash(str(raw.name));
  const groupTags = parseGroupTags(str(raw.groupTags));
  if (!name) errors.name = "Enter a team name.";
  else if (name.length > PEOPLE_LIMITS.teamName) errors.name = `Keep the team name to ${PEOPLE_LIMITS.teamName} characters.`;
  const long = groupTags.find((t) => t.length > PEOPLE_LIMITS.groupTag);
  if (long) errors.groupTags = `Group "${long.slice(0, 20)}…" is longer than ${PEOPLE_LIMITS.groupTag} characters.`;
  else if (groupTags.length > PEOPLE_LIMITS.groupTags) errors.groupTags = `A team can list up to ${PEOPLE_LIMITS.groupTags} groups.`;
  if (Object.keys(errors).length) return { ok: false as const, errors };
  return { ok: true as const, team: { name, groupTags } };
}

export type PastedPerson = PersonInput & { line: number };
export type PasteProblem = { line: number; text: string; reason: string };

/** Split one CSV line into fields, handling quotes ("Smith, Jo"). */
function splitLine(line: string): string[] {
  const separator = line.includes("\t") ? "\t" : line.includes(";") && !line.includes(",") ? ";" : ",";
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

/**
 * Read a people list pasted from a spreadsheet. One person per line:
 * name, work email, then optionally team and job title. A header row
 * ("name, email, ...") is skipped. Bad rows are reported by line number.
 */
export function parsePeopleList(input: string) {
  const people: PastedPerson[] = [];
  const problems: PasteProblem[] = [];
  const seen = new Set<string>();
  const lines = input.replace(/^﻿/, "").split(/\r\n|\n|\r/);
  for (const [index, raw] of lines.entries()) {
    const line = index + 1;
    const text = raw.trim();
    if (!text) continue;
    const [name = "", email = "", teamName = "", jobTitle = "", ...rest] = splitLine(text);
    if (!people.length && !problems.length && /^name$/i.test(name) && /^(work )?e-?mail( address)?$/i.test(email)) continue;
    const bad = (reason: string) => problems.push({ line, text, reason });
    if (rest.some((f) => f !== "")) {
      bad("too many columns (expected name, email, team, job title)");
      continue;
    }
    const checked = validatePerson({ name, email: email.replace(/^<|>$/g, ""), jobTitle });
    if (!checked.ok) {
      bad(Object.values(checked.errors).join(" ").replace(/\.$/, "").toLowerCase().replace(/^enter /, "needs "));
      continue;
    }
    const team = squash(teamName);
    if (team.length > PEOPLE_LIMITS.teamName) {
      bad(`team name is longer than ${PEOPLE_LIMITS.teamName} characters`);
      continue;
    }
    if (seen.has(checked.person.email)) {
      bad("this email appears earlier in the list");
      continue;
    }
    seen.add(checked.person.email);
    people.push({ ...checked.person, teamName: team || null, line });
  }
  const tooMany = people.length > MAX_PEOPLE_PER_PASTE;
  return { people: people.slice(0, MAX_PEOPLE_PER_PASTE), problems, tooMany };
}
