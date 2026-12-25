/** Role profiles: limits, levels and checks shared by the server and the browser (no database imports). */

export const ROLE_LIMITS = { title: 120, family: 60, summary: 600, competency: 120, looksLike: 400, competencies: 15, profiles: 300, next: 10 } as const;

/** The same 1-5 scale as development plans, so a gap between two roles can become a goal. */
export const ROLE_LEVELS = [
  { level: 1, name: "Starting", meaning: "Knows the basics and has someone close by to help." },
  { level: 2, name: "Building", meaning: "Handles the usual work, and asks when something is new." },
  { level: 3, name: "Confident", meaning: "Works without help, including when things don't go to plan." },
  { level: 4, name: "Guiding", meaning: "Helps other people do it well and keeps the standard up." },
  { level: 5, name: "Shaping", meaning: "Decides how it is done across the organization." },
] as const;

export const levelName = (level: number) => ROLE_LEVELS.find((l) => l.level === level)?.name ?? "";
/** "3, Confident" */
export const levelLabel = (level: number) => `${level}, ${levelName(level)}`;

export type RoleCompetency = { name: string; level: number; looksLike: string };
export type ProfileInput = { title: string; family: string; summary: string; competencies: RoleCompetency[] };

export type CompetencyErrors = { name?: string; level?: string; looksLike?: string };
export type ProfileErrors = { title?: string; family?: string; summary?: string; list?: string; competencies?: Record<number, CompetencyErrors> };

const squash = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const prose = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const tooLong = (max: number) => `Keep this to ${max} characters.`;

/** Two spellings of a competency are the same when they differ only in case or spacing. */
export const competencyKey = (name: string) => squash(name).toLowerCase();

/** Check a profile from the browser. `raw` can be anything. */
export function validateProfile(raw: unknown): { ok: true; profile: ProfileInput } | { ok: false; errors: ProfileErrors } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const errors: ProfileErrors = {};
  const title = squash(r.title);
  const family = squash(r.family);
  const summary = prose(r.summary);
  if (!title) errors.title = "Give the role a title.";
  else if (title.length > ROLE_LIMITS.title) errors.title = tooLong(ROLE_LIMITS.title);
  if (family.length > ROLE_LIMITS.family) errors.family = tooLong(ROLE_LIMITS.family);
  if (summary.length > ROLE_LIMITS.summary) errors.summary = tooLong(ROLE_LIMITS.summary);

  const list = Array.isArray(r.competencies) ? r.competencies : [];
  if (!list.length) errors.list = "Add at least one competency.";
  else if (list.length > ROLE_LIMITS.competencies) errors.list = `Use ${ROLE_LIMITS.competencies} competencies or fewer.`;
  const rows: Record<number, CompetencyErrors> = {};
  const seen = new Set<string>();
  const competencies = list.slice(0, ROLE_LIMITS.competencies).map((item, n): RoleCompetency => {
    const c = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const name = squash(c.name);
    const looksLike = prose(c.looksLike);
    const level = Number(c.level);
    const e: CompetencyErrors = {};
    if (!name) e.name = "Name the competency.";
    else if (name.length > ROLE_LIMITS.competency) e.name = tooLong(ROLE_LIMITS.competency);
    else if (seen.has(competencyKey(name))) e.name = "This competency is already in the role.";
    if (!Number.isInteger(level) || level < 1 || level > 5) e.level = "Choose a level.";
    if (looksLike.length > ROLE_LIMITS.looksLike) e.looksLike = tooLong(ROLE_LIMITS.looksLike);
    seen.add(competencyKey(name));
    if (Object.keys(e).length) rows[n] = e;
    return { name, level, looksLike };
  });
  if (Object.keys(rows).length) errors.competencies = rows;
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, profile: { title, family, summary, competencies } };
}

/** Roles by job family, families in order with "Other roles" last. */
export function byFamily<T extends { family: string; title: string }>(roles: T[]): { family: string; roles: T[] }[] {
  const groups = new Map<string, { family: string; roles: T[] }>();
  for (const r of roles) {
    const key = r.family.toLowerCase();
    const group = groups.get(key) ?? { family: r.family, roles: [] };
    group.roles.push(r);
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort((a, b) => Number(!a.family) - Number(!b.family) || a.family.localeCompare(b.family))
    .map((g) => ({ family: g.family || "Other roles", roles: g.roles }));
}
