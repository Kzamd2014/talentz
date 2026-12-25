/**
 * Talent pools: people being developed for a type of role, with how ready
 * each is for it, what their development plans hold, and whether the pool has
 * as many ready-now people as the practitioner is aiming for.
 *
 * Named judgements under the same rules as succession: practitioners and
 * owners only (managers get nothing from here, not even counts), pseudonymous
 * mode applies (personLabel), and nothing reads survey answers, 360 answers,
 * self-ratings or talent review placements (static test).
 */
import { and, asc, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { devAction, devGoal, devPlan, keyRole, organization, person, successor, talentPool, talentPoolMember, team } from "@/db/schema";
import { isoDay, isOverdue } from "@/lib/dev-plans/check-ins";
import { countPool, POOL_NAME_MAX, POOL_NOTE_MAX, POOL_PURPOSE_MAX, type PoolCounts, READY_AIM_MAX } from "@/lib/succession/pools";
import { READINESS_LABELS, type Readiness } from "@/lib/succession/readiness";
import { personLabel } from "./pseudonyms";

export type PoolActions = { total: number; done: number; overdue: number };
export type PoolSummary = {
  id: string;
  name: string;
  purpose: string;
  readyAim: number;
  counts: PoolCounts;
  /** People with no open development plan. */
  withoutPlan: number;
  /** Actions in members' open development plans, added up. */
  actions: PoolActions;
};

const poolRows = (db: Db, orgId: string, where?: SQL) =>
  db
    .select({ id: talentPool.id, name: talentPool.name, purpose: talentPool.purpose, readyAim: talentPool.readyAim })
    .from(talentPool)
    .where(and(eq(talentPool.orgId, orgId), where))
    .orderBy(asc(talentPool.name), asc(talentPool.id));

async function memberRows(db: Db, orgId: string, poolIds: string[]) {
  if (!poolIds.length) return [];
  return db
    .select({
      id: talentPoolMember.id,
      poolId: talentPoolMember.poolId,
      personId: talentPoolMember.personId,
      person: personLabel,
      team: team.name,
      // A title can give away who a code is.
      jobTitle: sql<string | null>`case when ${organization.pseudonymous} then null else ${person.jobTitle} end`,
      readiness: talentPoolMember.readiness,
      note: talentPoolMember.note,
    })
    .from(talentPoolMember)
    .innerJoin(person, and(eq(person.id, talentPoolMember.personId), eq(person.orgId, orgId)))
    .innerJoin(organization, eq(organization.id, person.orgId))
    .leftJoin(team, and(eq(team.id, person.teamId), eq(team.orgId, orgId)))
    .where(inArray(talentPoolMember.poolId, poolIds))
    .orderBy(asc(talentPoolMember.readiness), asc(personLabel));
}

export type MemberPlan = { id: string; title: string };
export type MemberAction = { id: string; text: string; dueOn: string | null; overdue: boolean };
type Development = { plans: MemberPlan[]; actions: PoolActions; next: MemberAction[] };

/** Open development plans and their actions, by person. */
async function development(db: Db, orgId: string, personIds: string[], today: string): Promise<Map<string, Development>> {
  const found = new Map<string, Development>();
  if (!personIds.length) return found;
  const rows = await db
    .select({
      personId: devPlan.personId,
      planId: devPlan.id,
      title: devPlan.title,
      actionId: devAction.id,
      text: devAction.text,
      status: devAction.status,
      dueOn: devAction.dueOn,
    })
    .from(devPlan)
    .leftJoin(devGoal, eq(devGoal.planId, devPlan.id))
    .leftJoin(devAction, eq(devAction.goalId, devGoal.id))
    .where(and(eq(devPlan.orgId, orgId), eq(devPlan.status, "open"), inArray(devPlan.personId, personIds)))
    .orderBy(asc(devPlan.createdAt), asc(devPlan.id), asc(devAction.dueOn), asc(devAction.position), asc(devAction.id));
  for (const r of rows) {
    const d = found.get(r.personId) ?? { plans: [], actions: { total: 0, done: 0, overdue: 0 }, next: [] };
    found.set(r.personId, d);
    if (!d.plans.some((p) => p.id === r.planId)) d.plans.push({ id: r.planId, title: r.title });
    if (!r.actionId || r.text === null || r.status === null) continue;
    const overdue = isOverdue({ dueOn: r.dueOn, status: r.status }, today);
    d.actions.total += 1;
    if (r.status === "done") d.actions.done += 1;
    else d.next.push({ id: r.actionId, text: r.text, dueOn: r.dueOn, overdue });
    if (overdue) d.actions.overdue += 1;
  }
  return found;
}

const addUp = (all: (Development | undefined)[]): PoolActions =>
  all.reduce((sum, d) => ({ total: sum.total + (d?.actions.total ?? 0), done: sum.done + (d?.actions.done ?? 0), overdue: sum.overdue + (d?.actions.overdue ?? 0) }), {
    total: 0,
    done: 0,
    overdue: 0,
  });

/** Every pool with its readiness and development figures. Practitioners and owners only. */
export async function listPools(db: Db, orgId: string, now = new Date()): Promise<PoolSummary[]> {
  const pools = await poolRows(db, orgId);
  const members = await memberRows(db, orgId, pools.map((p) => p.id));
  const dev = await development(db, orgId, [...new Set(members.map((m) => m.personId))], isoDay(now));
  return pools.map((p) => {
    const own = members.filter((m) => m.poolId === p.id);
    return { ...p, counts: countPool(own), withoutPlan: own.filter((m) => !dev.has(m.personId)).length, actions: addUp(own.map((m) => dev.get(m.personId))) };
  });
}

export type PoolMember = {
  id: string;
  personId: string;
  person: string;
  team: string | null;
  jobTitle: string | null;
  readiness: Readiness;
  note: string;
  plans: MemberPlan[];
  actions: PoolActions;
  /** Actions still to do, soonest first. */
  next: MemberAction[];
  /** Other pools they are in: they count in each. */
  otherPools: { id: string; name: string }[];
  /** Key roles they're named for in the succession plan. */
  successorFor: { id: string; title: string; readiness: Readiness }[];
};
export type PoolDetail = PoolSummary & { members: PoolMember[] };

export async function getPool(db: Db, orgId: string, poolId: string, now = new Date()): Promise<PoolDetail | null> {
  const [pool] = await poolRows(db, orgId, eq(talentPool.id, poolId));
  if (!pool) return null;
  const rows = await memberRows(db, orgId, [pool.id]);
  const ids = rows.map((r) => r.personId);
  const dev = await development(db, orgId, ids, isoDay(now));
  const others = ids.length
    ? await db
        .select({ personId: talentPoolMember.personId, id: talentPool.id, name: talentPool.name })
        .from(talentPoolMember)
        .innerJoin(talentPool, and(eq(talentPool.id, talentPoolMember.poolId), eq(talentPool.orgId, orgId)))
        .where(inArray(talentPoolMember.personId, ids))
        .orderBy(asc(talentPool.name))
    : [];
  const roles = ids.length
    ? await db
        .select({ personId: successor.personId, id: keyRole.id, title: keyRole.title, readiness: successor.readiness })
        .from(successor)
        .innerJoin(keyRole, and(eq(keyRole.id, successor.roleId), eq(keyRole.orgId, orgId)))
        .where(inArray(successor.personId, ids))
        .orderBy(asc(keyRole.title))
    : [];
  const members = rows.map((r): PoolMember => {
    const d = dev.get(r.personId);
    return {
      id: r.id,
      personId: r.personId,
      person: r.person,
      team: r.team,
      jobTitle: r.jobTitle,
      readiness: r.readiness,
      note: r.note,
      plans: d?.plans ?? [],
      actions: d?.actions ?? { total: 0, done: 0, overdue: 0 },
      // Undated last; plans come back one after another, so sort across them.
      next: [...(d?.next ?? [])].sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999")),
      otherPools: others.filter((o) => o.personId === r.personId && o.id !== pool.id).map(({ id, name }) => ({ id, name })),
      successorFor: roles.filter((o) => o.personId === r.personId).map(({ id, title, readiness }) => ({ id, title, readiness })),
    };
  });
  return { ...pool, counts: countPool(rows), withoutPlan: members.filter((m) => !m.plans.length).length, actions: addUp(ids.map((i) => dev.get(i))), members };
}

export type PoolInput = { name: string; purpose: string; readyAim: number };
export type PoolResult = { ok: true; id: string } | { ok: false; reason: "name" | "purpose" | "aim" | "not-found" };

function checkPool(input: PoolInput): { ok: false; reason: "name" | "purpose" | "aim" } | { ok: true; values: PoolInput } {
  const name = input.name.trim().replace(/\s+/g, " ");
  const purpose = input.purpose.trim();
  if (!name || name.length > POOL_NAME_MAX) return { ok: false, reason: "name" };
  if (purpose.length > POOL_PURPOSE_MAX) return { ok: false, reason: "purpose" };
  if (!Number.isInteger(input.readyAim) || input.readyAim < 1 || input.readyAim > READY_AIM_MAX) return { ok: false, reason: "aim" };
  return { ok: true, values: { name, purpose, readyAim: input.readyAim } };
}

export async function createPool(db: Db, orgId: string, input: PoolInput): Promise<PoolResult> {
  const checked = checkPool(input);
  if (!checked.ok) return checked;
  const [row] = await db.insert(talentPool).values({ orgId, ...checked.values }).returning({ id: talentPool.id });
  return { ok: true, id: row.id };
}

export async function updatePool(db: Db, orgId: string, poolId: string, input: PoolInput): Promise<PoolResult> {
  const checked = checkPool(input);
  if (!checked.ok) return checked;
  const [row] = await db
    .update(talentPool)
    .set({ ...checked.values, updatedAt: new Date() })
    .where(and(eq(talentPool.orgId, orgId), eq(talentPool.id, poolId)))
    .returning({ id: talentPool.id });
  return row ? { ok: true, id: row.id } : { ok: false, reason: "not-found" };
}

export async function deletePool(db: Db, orgId: string, poolId: string): Promise<boolean> {
  const rows = await db.delete(talentPool).where(and(eq(talentPool.orgId, orgId), eq(talentPool.id, poolId))).returning({ id: talentPool.id });
  return rows.length > 0;
}

export type MemberInput = { readiness: Readiness; note: string };
export type MemberResult = "ok" | "not-found" | "duplicate" | "note";

export async function addMember(db: Db, orgId: string, poolId: string, personId: string, input: MemberInput): Promise<MemberResult> {
  const note = input.note.trim();
  if (note.length > POOL_NOTE_MAX) return "note";
  const [pool] = await db.select({ id: talentPool.id }).from(talentPool).where(and(eq(talentPool.orgId, orgId), eq(talentPool.id, poolId)));
  const [who] = await db.select({ id: person.id }).from(person).where(and(eq(person.orgId, orgId), eq(person.id, personId)));
  if (!pool || !who) return "not-found";
  const added = await db
    .insert(talentPoolMember)
    .values({ poolId, personId, readiness: input.readiness, note })
    .onConflictDoNothing({ target: [talentPoolMember.poolId, talentPoolMember.personId] })
    .returning({ id: talentPoolMember.id });
  return added.length ? "ok" : "duplicate";
}

/** The member row if it belongs to a pool in this organization. */
async function ownedMember(db: Db, orgId: string, memberId: string) {
  const [row] = await db
    .select({ id: talentPoolMember.id, poolId: talentPoolMember.poolId })
    .from(talentPoolMember)
    .innerJoin(talentPool, and(eq(talentPool.id, talentPoolMember.poolId), eq(talentPool.orgId, orgId)))
    .where(eq(talentPoolMember.id, memberId));
  return row ?? null;
}

export async function updateMember(db: Db, orgId: string, memberId: string, input: MemberInput): Promise<Exclude<MemberResult, "duplicate">> {
  const note = input.note.trim();
  if (note.length > POOL_NOTE_MAX) return "note";
  const row = await ownedMember(db, orgId, memberId);
  if (!row) return "not-found";
  await db.update(talentPoolMember).set({ readiness: input.readiness, note, updatedAt: new Date() }).where(eq(talentPoolMember.id, row.id));
  return "ok";
}

/** The pool they were taken out of, or null if there was no such member. */
export async function removeMember(db: Db, orgId: string, memberId: string): Promise<string | null> {
  const row = await ownedMember(db, orgId, memberId);
  if (!row) return null;
  await db.delete(talentPoolMember).where(eq(talentPoolMember.id, row.id));
  return row.poolId;
}

/** People who could be added to a pool: everyone in the organization who isn't in it. */
export async function poolCandidates(db: Db, orgId: string, poolId: string) {
  const members = await memberRows(db, orgId, [poolId]);
  const taken = new Set(members.map((m) => m.personId));
  const rows = await db
    .select({ id: person.id, label: personLabel, team: team.name })
    .from(person)
    .innerJoin(organization, eq(organization.id, person.orgId))
    .leftJoin(team, and(eq(team.id, person.teamId), eq(team.orgId, orgId)))
    .where(eq(person.orgId, orgId))
    .orderBy(asc(personLabel));
  return rows.filter((r) => !taken.has(r.id));
}

/** The pools a person is in, with readiness and note, for their data download. */
export async function poolsForExport(db: Db, orgId: string, personId: string) {
  const rows = await db
    .select({ pool: talentPool.name, readiness: talentPoolMember.readiness, note: talentPoolMember.note })
    .from(talentPoolMember)
    .innerJoin(talentPool, and(eq(talentPool.id, talentPoolMember.poolId), eq(talentPool.orgId, orgId)))
    .where(eq(talentPoolMember.personId, personId))
    .orderBy(asc(talentPool.name));
  return rows.map((r) => ({ pool: r.pool, readiness: READINESS_LABELS[r.readiness], note: r.note }));
}
