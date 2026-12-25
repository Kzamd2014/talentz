/**
 * Role profiles and career paths: what each role asks for (competencies with
 * a level from 1 to 5) and which roles it can lead to. About roles, never
 * people: no function here reads or returns a person, a development plan, or
 * anything from surveys, 360s, talent reviews or succession (static test).
 *
 * Every function takes the signed-in user's organization and only touches
 * rows in it.
 */
import { aliasedTable, and, asc, count, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { organization, rolePathStep, roleProfile, roleProfileCompetency, template } from "@/db/schema";
import { EXAMPLE_PROFILES } from "@/lib/roles/examples";
import { competencyKey, type ProfileInput, ROLE_LIMITS, type RoleCompetency } from "@/lib/roles/profiles";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type RoleLink = { id: string; title: string };
export type RoleProfileSummary = { id: string; title: string; family: string; summary: string; competencies: number; next: RoleLink[] };

const byTitle = [asc(sql`lower(${roleProfile.title})`), asc(roleProfile.id)];

/** Every role profile, by title, with where each can lead. */
export async function listRoleProfiles(db: Db, orgId: string): Promise<RoleProfileSummary[]> {
  const next = aliasedTable(roleProfile, "next_role");
  const [roles, counts, steps] = await Promise.all([
    db
      .select({ id: roleProfile.id, title: roleProfile.title, family: roleProfile.family, summary: roleProfile.summary })
      .from(roleProfile)
      .where(eq(roleProfile.orgId, orgId))
      .orderBy(...byTitle),
    db
      .select({ id: roleProfileCompetency.profileId, n: count() })
      .from(roleProfileCompetency)
      .innerJoin(roleProfile, eq(roleProfile.id, roleProfileCompetency.profileId))
      .where(eq(roleProfile.orgId, orgId))
      .groupBy(roleProfileCompetency.profileId),
    db
      .select({ fromId: rolePathStep.fromId, id: next.id, title: next.title })
      .from(rolePathStep)
      .innerJoin(next, and(eq(next.id, rolePathStep.toId), eq(next.orgId, orgId)))
      .orderBy(asc(sql`lower(${next.title})`)),
  ]);
  return roles.map((r) => ({
    ...r,
    competencies: counts.find((c) => c.id === r.id)?.n ?? 0,
    next: steps.filter((s) => s.fromId === r.id).map(({ id, title }) => ({ id, title })),
  }));
}

export type RoleProfileDetail = {
  id: string;
  title: string;
  family: string;
  summary: string;
  competencies: RoleCompetency[];
  /** Roles this one can lead to. */
  next: RoleLink[];
  /** Roles that can lead here. */
  from: RoleLink[];
  /** Give it back when saving, so an edit can't undo someone else's. */
  version: number;
};

export async function getRoleProfile(db: Db, orgId: string, profileId: string): Promise<RoleProfileDetail | null> {
  const [row] = await db
    .select()
    .from(roleProfile)
    .where(and(eq(roleProfile.orgId, orgId), eq(roleProfile.id, profileId)));
  if (!row) return null;
  const linked = (from: "fromId" | "toId", to: "fromId" | "toId") =>
    db
      .select({ id: roleProfile.id, title: roleProfile.title })
      .from(rolePathStep)
      .innerJoin(roleProfile, and(eq(roleProfile.id, rolePathStep[to]), eq(roleProfile.orgId, orgId)))
      .where(eq(rolePathStep[from], row.id))
      .orderBy(...byTitle);
  const [competencies, next, from] = await Promise.all([
    db
      .select({ name: roleProfileCompetency.name, level: roleProfileCompetency.level, looksLike: roleProfileCompetency.looksLike })
      .from(roleProfileCompetency)
      .where(eq(roleProfileCompetency.profileId, row.id))
      .orderBy(asc(roleProfileCompetency.position), asc(roleProfileCompetency.id)),
    linked("fromId", "toId"),
    linked("toId", "fromId"),
  ]);
  return { id: row.id, title: row.title, family: row.family, summary: row.summary, competencies, next, from, version: row.updatedAt.getTime() };
}

/**
 * Names to offer while typing, so the same competency is spelled the same way
 * in two roles and they can be compared: those in other roles first, then the
 * organization's competency templates.
 */
export async function roleSuggestions(db: Db, orgId: string): Promise<{ competencies: string[]; families: string[] }> {
  const [used, families, sets] = await Promise.all([
    db
      .selectDistinct({ name: roleProfileCompetency.name })
      .from(roleProfileCompetency)
      .innerJoin(roleProfile, eq(roleProfile.id, roleProfileCompetency.profileId))
      .where(eq(roleProfile.orgId, orgId))
      .orderBy(asc(roleProfileCompetency.name)),
    db
      .selectDistinct({ family: roleProfile.family })
      .from(roleProfile)
      .where(and(eq(roleProfile.orgId, orgId), ne(roleProfile.family, "")))
      .orderBy(asc(roleProfile.family)),
    db
      .select({ content: template.content })
      .from(template)
      .where(and(eq(template.kind, "competency"), or(isNull(template.orgId), eq(template.orgId, orgId))))
      .orderBy(asc(template.name)),
  ]);
  const names = new Map<string, string>();
  for (const name of [...used.map((u) => u.name), ...sets.flatMap((s) => s.content.competencies.map((c) => c.name))]) {
    if (name.trim() && !names.has(competencyKey(name))) names.set(competencyKey(name), name);
  }
  return { competencies: [...names.values()], families: families.map((f) => f.family) };
}

export type SaveRoleResult = { ok: true; id: string } | { ok: false; reason: "not-found" | "title-taken" | "changed" | "too-many" };

/** Changes to one organization's roles run one at a time, so the title and limit checks hold. */
async function lockOrg(tx: Tx, orgId: string) {
  const [row] = await tx.select({ id: organization.id }).from(organization).where(eq(organization.id, orgId)).for("update");
  return Boolean(row);
}

async function titleTaken(tx: Tx, orgId: string, title: string, exceptId?: string) {
  const [row] = await tx
    .select({ id: roleProfile.id })
    .from(roleProfile)
    .where(and(eq(roleProfile.orgId, orgId), sql`lower(${roleProfile.title}) = lower(${title})`, exceptId ? ne(roleProfile.id, exceptId) : undefined))
    .limit(1);
  return Boolean(row);
}

async function countProfiles(tx: Tx, orgId: string) {
  const [{ n }] = await tx.select({ n: count() }).from(roleProfile).where(eq(roleProfile.orgId, orgId));
  return n;
}

async function insertProfile(tx: Tx, orgId: string, input: ProfileInput) {
  const now = new Date();
  const [row] = await tx
    .insert(roleProfile)
    .values({ orgId, title: input.title, family: input.family, summary: input.summary, createdAt: now, updatedAt: now })
    .returning({ id: roleProfile.id });
  await insertCompetencies(tx, row.id, input.competencies);
  return row.id;
}

async function insertCompetencies(tx: Tx, profileId: string, list: RoleCompetency[]) {
  if (!list.length) return;
  await tx.insert(roleProfileCompetency).values(list.map((c, position) => ({ profileId, name: c.name, level: c.level, looksLike: c.looksLike, position })));
}

/** Add a role. `input` has been through validateProfile. */
export async function createRoleProfile(db: Db, orgId: string, input: ProfileInput): Promise<SaveRoleResult> {
  return db.transaction(async (tx) => {
    if (!(await lockOrg(tx, orgId))) return { ok: false, reason: "not-found" } as const;
    if ((await countProfiles(tx, orgId)) >= ROLE_LIMITS.profiles) return { ok: false, reason: "too-many" } as const;
    if (await titleTaken(tx, orgId, input.title)) return { ok: false, reason: "title-taken" } as const;
    return { ok: true, id: await insertProfile(tx, orgId, input) } as const;
  });
}

/** Save a whole role, unless it changed since `version`. */
export async function updateRoleProfile(db: Db, orgId: string, profileId: string, input: ProfileInput, version: number): Promise<SaveRoleResult> {
  return db.transaction(async (tx) => {
    if (!(await lockOrg(tx, orgId))) return { ok: false, reason: "not-found" } as const;
    const [row] = await tx
      .select({ updatedAt: roleProfile.updatedAt })
      .from(roleProfile)
      .where(and(eq(roleProfile.orgId, orgId), eq(roleProfile.id, profileId)));
    if (!row) return { ok: false, reason: "not-found" } as const;
    if (row.updatedAt.getTime() !== version) return { ok: false, reason: "changed" } as const;
    if (await titleTaken(tx, orgId, input.title, profileId)) return { ok: false, reason: "title-taken" } as const;
    await tx
      .update(roleProfile)
      // Always later than before, even within the same millisecond.
      .set({ title: input.title, family: input.family, summary: input.summary, updatedAt: new Date(Math.max(Date.now(), version + 1)) })
      .where(eq(roleProfile.id, profileId));
    await tx.delete(roleProfileCompetency).where(eq(roleProfileCompetency.profileId, profileId));
    await insertCompetencies(tx, profileId, input.competencies);
    return { ok: true, id: profileId } as const;
  });
}

/** Delete a role and the path steps to and from it. People and development plans aren't touched. */
export async function deleteRoleProfile(db: Db, orgId: string, profileId: string): Promise<boolean> {
  const rows = await db
    .delete(roleProfile)
    .where(and(eq(roleProfile.orgId, orgId), eq(roleProfile.id, profileId)))
    .returning({ id: roleProfile.id });
  return rows.length > 0;
}

export type StepResult = "ok" | "not-found" | "same" | "duplicate" | "too-many";

/** Say that `fromId` can lead to `toId`. A step back or sideways is fine. */
export async function addPathStep(db: Db, orgId: string, fromId: string, toId: string): Promise<StepResult> {
  if (fromId === toId) return "same";
  return db.transaction(async (tx) => {
    if (!(await lockOrg(tx, orgId))) return "not-found";
    const found = await tx
      .select({ id: roleProfile.id })
      .from(roleProfile)
      .where(and(eq(roleProfile.orgId, orgId), inArray(roleProfile.id, [fromId, toId])));
    if (found.length !== 2) return "not-found";
    const steps = await tx.select({ toId: rolePathStep.toId }).from(rolePathStep).where(eq(rolePathStep.fromId, fromId));
    if (steps.some((s) => s.toId === toId)) return "duplicate";
    if (steps.length >= ROLE_LIMITS.next) return "too-many";
    await tx.insert(rolePathStep).values({ fromId, toId });
    return "ok";
  });
}

export async function removePathStep(db: Db, orgId: string, fromId: string, toId: string): Promise<boolean> {
  const own = db.select({ id: roleProfile.id }).from(roleProfile).where(eq(roleProfile.orgId, orgId));
  const rows = await db
    .delete(rolePathStep)
    .where(and(eq(rolePathStep.fromId, fromId), eq(rolePathStep.toId, toId), inArray(rolePathStep.fromId, own)))
    .returning({ toId: rolePathStep.toId });
  return rows.length > 0;
}

/** Add the example roles and their paths. Only for an organization with no roles yet. */
export async function addExampleRoles(db: Db, orgId: string): Promise<"ok" | "not-empty" | "not-found"> {
  return db.transaction(async (tx) => {
    if (!(await lockOrg(tx, orgId))) return "not-found";
    if (await countProfiles(tx, orgId)) return "not-empty";
    const ids = new Map<string, string>();
    for (const p of EXAMPLE_PROFILES) ids.set(p.title, await insertProfile(tx, orgId, p));
    await tx.insert(rolePathStep).values(EXAMPLE_PROFILES.flatMap((p) => p.next.map((n) => ({ fromId: ids.get(p.title)!, toId: ids.get(n)! }))));
    return "ok";
  });
}
