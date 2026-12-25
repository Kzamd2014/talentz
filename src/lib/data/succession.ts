/**
 * Key roles and succession (Release 4 task 12). Practitioners and owners keep
 * a list of key roles (title, team, optional current holder) and, for each,
 * possible successors from People with a readiness: ready now, in 1-2 years,
 * or in 3+ years. Readiness only: no flight-risk or "regretted loss" fields.
 *
 * Named judgements, kept apart from surveys: nothing here reads survey
 * answers, 360 rater answers or self-ratings (static test).
 *
 * Managers see roles on their own teams, read-only: by name and readiness only
 * successors on their own teams, without notes, and a bare count of the rest
 * (no readiness split, so it can't be worked out by subtraction).
 * Pseudonymous mode applies (personLabel).
 */
import { aliasedTable, and, asc, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { devPlan, keyRole, managerTeam, organization, person, successor, team } from "@/db/schema";
import { type Bench, benchOf, READINESS, READINESS_LABELS, type Readiness } from "@/lib/succession/readiness";
import type { PlanRole } from "@/lib/succession/what-if";
import { personLabel } from "./pseudonyms";

export { READINESS, READINESS_LABELS };
export type { Bench, Readiness };
export const TITLE_MAX = 120;
export const SUCCESSOR_NOTE_MAX = 500;

export function readReadiness(v: unknown): Readiness | null {
  return READINESS.includes(v as Readiness) ? (v as Readiness) : null;
}

const holder = aliasedTable(person, "holder");
const holderOrg = aliasedTable(organization, "holder_org");
const holderTeam = aliasedTable(team, "holder_team");
/** personLabel for the role holder (aliased tables). */
const holderLabel = sql<string | null>`case when ${holderOrg.pseudonymous} then ${holder.code} else ${holder.name} end`;

export type RoleSummary = {
  id: string;
  title: string;
  team: string | null;
  holder: string | null;
  bench: Bench;
};

async function roleRows(db: Db, orgId: string, where?: SQL) {
  const roles = await db
    .select({
      id: keyRole.id,
      title: keyRole.title,
      teamId: keyRole.teamId,
      team: team.name,
      holderId: keyRole.holderPersonId,
      holder: holderLabel,
      holderTeam: holderTeam.name,
    })
    .from(keyRole)
    .leftJoin(team, and(eq(team.id, keyRole.teamId), eq(team.orgId, orgId)))
    .leftJoin(holder, and(eq(holder.id, keyRole.holderPersonId), eq(holder.orgId, orgId)))
    .leftJoin(holderOrg, eq(holderOrg.id, holder.orgId))
    .leftJoin(holderTeam, and(eq(holderTeam.id, holder.teamId), eq(holderTeam.orgId, orgId)))
    .where(and(eq(keyRole.orgId, orgId), where))
    .orderBy(asc(keyRole.title));
  return roles;
}

async function successorRows(db: Db, orgId: string, roleIds: string[]) {
  if (!roleIds.length) return [];
  return db
    .select({
      id: successor.id,
      roleId: successor.roleId,
      personId: successor.personId,
      person: personLabel,
      teamId: person.teamId,
      team: team.name,
      readiness: successor.readiness,
      note: successor.note,
    })
    .from(successor)
    .innerJoin(person, and(eq(person.id, successor.personId), eq(person.orgId, orgId)))
    .innerJoin(organization, eq(organization.id, person.orgId))
    .leftJoin(team, and(eq(team.id, person.teamId), eq(team.orgId, orgId)))
    .where(inArray(successor.roleId, roleIds))
    .orderBy(asc(successor.readiness), asc(personLabel));
}

/** Every key role with its bench strength. Practitioners and owners. */
export async function listRoles(db: Db, orgId: string): Promise<RoleSummary[]> {
  const roles = await roleRows(db, orgId);
  const succ = await successorRows(db, orgId, roles.map((r) => r.id));
  return roles.map((r) => ({
    id: r.id,
    title: r.title,
    team: r.team,
    holder: r.holder,
    bench: benchOf(succ.filter((s) => s.roleId === r.id)),
  }));
}

/**
 * The whole plan for the what-if page: who holds each role and who is named
 * for it, without notes. Practitioners and owners only, never managers.
 */
export async function getPlanRoles(db: Db, orgId: string): Promise<PlanRole[]> {
  const roles = await roleRows(db, orgId);
  const succ = await successorRows(db, orgId, roles.map((r) => r.id));
  return roles.map((r) => ({
    id: r.id,
    title: r.title,
    team: r.team,
    holder: r.holderId && r.holder ? { id: r.holderId, label: r.holder, team: r.holderTeam } : null,
    successors: succ.filter((s) => s.roleId === r.id).map((s) => ({ personId: s.personId, label: s.person, team: s.team, readiness: s.readiness })),
  }));
}

/** Organization summary: how many roles, and which have no one ready now. */
export function successionSummary(roles: RoleSummary[]) {
  const noReady = roles.filter((r) => r.bench.readyNow === 0);
  return {
    roles: roles.length,
    noReadyNow: noReady.map((r) => ({ id: r.id, title: r.title, team: r.team })),
    noSuccessor: roles.filter((r) => r.bench.readyNow + r.bench.readyLater === 0).length,
  };
}

export type RoleSuccessor = { id: string; personId: string; person: string; team: string | null; readiness: Readiness; note: string; planId: string | null };
export type RoleDetail = RoleSummary & { teamId: string | null; holderId: string | null; successors: RoleSuccessor[] };

async function openPlans(db: Db, orgId: string, personIds: string[]) {
  if (!personIds.length) return new Map<string, string>();
  const rows = await db
    .select({ id: devPlan.id, personId: devPlan.personId })
    .from(devPlan)
    .where(and(eq(devPlan.orgId, orgId), eq(devPlan.status, "open"), inArray(devPlan.personId, personIds)));
  return new Map(rows.map((r) => [r.personId, r.id]));
}

export async function getRole(db: Db, orgId: string, roleId: string): Promise<RoleDetail | null> {
  const [role] = await roleRows(db, orgId, eq(keyRole.id, roleId));
  if (!role) return null;
  const succ = await successorRows(db, orgId, [role.id]);
  const plans = await openPlans(db, orgId, succ.map((s) => s.personId));
  return {
    id: role.id,
    title: role.title,
    team: role.team,
    teamId: role.teamId,
    holder: role.holder,
    holderId: role.holderId,
    bench: benchOf(succ),
    successors: succ.map((s) => ({ id: s.id, personId: s.personId, person: s.person, team: s.team, readiness: s.readiness, note: s.note, planId: plans.get(s.personId) ?? null })),
  };
}

export type RoleInput = { title: string; teamId: string | null; holderPersonId: string | null };
export type RoleResult = { ok: true; id: string } | { ok: false; reason: "title" | "team" | "holder" | "not-found" };

async function checkRoleInput(db: Db, orgId: string, input: RoleInput): Promise<{ ok: false; reason: "title" | "team" | "holder" } | { ok: true; title: string }> {
  const title = input.title.trim().replace(/\s+/g, " ");
  if (!title || title.length > TITLE_MAX) return { ok: false, reason: "title" };
  if (input.teamId) {
    const [t] = await db.select({ id: team.id }).from(team).where(and(eq(team.id, input.teamId), eq(team.orgId, orgId)));
    if (!t) return { ok: false, reason: "team" };
  }
  if (input.holderPersonId) {
    const [p] = await db.select({ id: person.id }).from(person).where(and(eq(person.id, input.holderPersonId), eq(person.orgId, orgId)));
    if (!p) return { ok: false, reason: "holder" };
  }
  return { ok: true, title };
}

export async function createRole(db: Db, orgId: string, input: RoleInput): Promise<RoleResult> {
  const checked = await checkRoleInput(db, orgId, input);
  if (!checked.ok) return checked;
  const [row] = await db
    .insert(keyRole)
    .values({ orgId, title: checked.title, teamId: input.teamId, holderPersonId: input.holderPersonId })
    .returning({ id: keyRole.id });
  return { ok: true, id: row.id };
}

export async function updateRole(db: Db, orgId: string, roleId: string, input: RoleInput): Promise<RoleResult> {
  const checked = await checkRoleInput(db, orgId, input);
  if (!checked.ok) return checked;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(keyRole)
      .set({ title: checked.title, teamId: input.teamId, holderPersonId: input.holderPersonId, updatedAt: new Date() })
      .where(and(eq(keyRole.orgId, orgId), eq(keyRole.id, roleId)))
      .returning({ id: keyRole.id });
    if (!row) return { ok: false, reason: "not-found" } as const;
    // The holder can't also be their own successor.
    if (input.holderPersonId) await tx.delete(successor).where(and(eq(successor.roleId, roleId), eq(successor.personId, input.holderPersonId)));
    return { ok: true, id: row.id } as const;
  });
}

export async function deleteRole(db: Db, orgId: string, roleId: string): Promise<boolean> {
  const rows = await db.delete(keyRole).where(and(eq(keyRole.orgId, orgId), eq(keyRole.id, roleId))).returning({ id: keyRole.id });
  return rows.length > 0;
}

export type SuccessorInput = { readiness: Readiness; note: string };
export type SuccessorResult = "ok" | "not-found" | "holder" | "duplicate" | "note";

const cleanNote = (s: string) => s.trim();

export async function addSuccessor(db: Db, orgId: string, roleId: string, personId: string, input: SuccessorInput): Promise<SuccessorResult> {
  const note = cleanNote(input.note);
  if (note.length > SUCCESSOR_NOTE_MAX) return "note";
  const [role] = await db
    .select({ holderId: keyRole.holderPersonId })
    .from(keyRole)
    .where(and(eq(keyRole.orgId, orgId), eq(keyRole.id, roleId)));
  if (!role) return "not-found";
  const [p] = await db.select({ id: person.id }).from(person).where(and(eq(person.id, personId), eq(person.orgId, orgId)));
  if (!p) return "not-found";
  if (role.holderId === personId) return "holder";
  const added = await db
    .insert(successor)
    .values({ roleId, personId, readiness: input.readiness, note })
    .onConflictDoNothing({ target: [successor.roleId, successor.personId] })
    .returning({ id: successor.id });
  return added.length ? "ok" : "duplicate";
}

/** The successor row if it belongs to a role in this organization. */
async function ownedSuccessor(db: Db, orgId: string, successorId: string) {
  const [row] = await db
    .select({ id: successor.id, roleId: successor.roleId })
    .from(successor)
    .innerJoin(keyRole, and(eq(keyRole.id, successor.roleId), eq(keyRole.orgId, orgId)))
    .where(eq(successor.id, successorId));
  return row ?? null;
}

export async function updateSuccessor(db: Db, orgId: string, successorId: string, input: SuccessorInput): Promise<SuccessorResult> {
  const note = cleanNote(input.note);
  if (note.length > SUCCESSOR_NOTE_MAX) return "note";
  const row = await ownedSuccessor(db, orgId, successorId);
  if (!row) return "not-found";
  await db.update(successor).set({ readiness: input.readiness, note, updatedAt: new Date() }).where(eq(successor.id, row.id));
  return "ok";
}

export async function removeSuccessor(db: Db, orgId: string, successorId: string): Promise<string | null> {
  const row = await ownedSuccessor(db, orgId, successorId);
  if (!row) return null;
  await db.delete(successor).where(eq(successor.id, row.id));
  return row.roleId;
}

/** People who could be added as successors to a role: everyone in the organization except the holder and current successors. */
export async function candidates(db: Db, orgId: string, roleId: string) {
  const role = await getRole(db, orgId, roleId);
  if (!role) return [];
  const taken = new Set([...(role.holderId ? [role.holderId] : []), ...role.successors.map((s) => s.personId)]);
  const rows = await db
    .select({ id: person.id, label: personLabel, team: team.name })
    .from(person)
    .innerJoin(organization, eq(organization.id, person.orgId))
    .leftJoin(team, and(eq(team.id, person.teamId), eq(team.orgId, orgId)))
    .where(eq(person.orgId, orgId))
    .orderBy(asc(personLabel));
  return rows.filter((r) => !taken.has(r.id));
}

// --- Managers: read-only, own teams only ----------------------------------------

async function managerTeamIds(db: Db, orgId: string, userId: string): Promise<string[]> {
  const rows = await db
    .select({ id: team.id })
    .from(managerTeam)
    .innerJoin(team, and(eq(team.id, managerTeam.teamId), eq(team.orgId, orgId)))
    .where(eq(managerTeam.userId, userId));
  return rows.map((r) => r.id);
}

export type ManagerRoleSummary = { id: string; title: string; team: string | null; holder: string | null; successors: number };

/**
 * Roles on the manager's teams. Only a total of successors, never split by
 * readiness: a split, beside the readiness of their own people, would give
 * away how ready the people they can't see are.
 */
export async function listManagerRoles(db: Db, orgId: string, userId: string): Promise<ManagerRoleSummary[]> {
  const teams = await managerTeamIds(db, orgId, userId);
  if (!teams.length) return [];
  const roles = await roleRows(db, orgId, inArray(keyRole.teamId, teams));
  const succ = await successorRows(db, orgId, roles.map((r) => r.id));
  return roles.map((r) => ({ id: r.id, title: r.title, team: r.team, holder: r.holder, successors: succ.filter((x) => x.roleId === r.id).length }));
}

export type ManagerRole = Omit<ManagerRoleSummary, "successors"> & {
  successors: { person: string; team: string | null; readiness: Readiness }[];
  /** Successors not on the manager's teams (or on no team): a count only, with no readiness. */
  others: number;
};

/** A role on one of the manager's teams, read-only: no notes, and only successors on their own teams by name. */
export async function getManagerRole(db: Db, orgId: string, userId: string, roleId: string): Promise<ManagerRole | null> {
  const teams = await managerTeamIds(db, orgId, userId);
  if (!teams.length) return null;
  const [role] = await roleRows(db, orgId, eq(keyRole.id, roleId));
  if (!role || !role.teamId || !teams.includes(role.teamId)) return null;
  const succ = await successorRows(db, orgId, [role.id]);
  const own = succ.filter((s) => s.teamId && teams.includes(s.teamId));
  return {
    id: role.id,
    title: role.title,
    team: role.team,
    holder: role.holder,
    successors: own.map((s) => ({ person: s.person, team: s.team, readiness: s.readiness })),
    others: succ.length - own.length,
  };
}

// --- Data download ---------------------------------------------------------------

/** Key roles a person holds and the roles they're a possible successor for, for their data download. */
export async function successionForExport(db: Db, orgId: string, personId: string) {
  const held = await db
    .select({ role: keyRole.title })
    .from(keyRole)
    .where(and(eq(keyRole.orgId, orgId), eq(keyRole.holderPersonId, personId)))
    .orderBy(asc(keyRole.title));
  const named = await db
    .select({ role: keyRole.title, readiness: successor.readiness, note: successor.note })
    .from(successor)
    .innerJoin(keyRole, and(eq(keyRole.id, successor.roleId), eq(keyRole.orgId, orgId)))
    .where(eq(successor.personId, personId))
    .orderBy(asc(keyRole.title));
  return {
    rolesHeld: held.map((r) => r.role),
    successorFor: named.map((r) => ({ role: r.role, readiness: READINESS_LABELS[r.readiness], note: r.note })),
  };
}

