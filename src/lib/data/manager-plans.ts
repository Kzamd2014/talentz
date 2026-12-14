/**
 * Development plans as a manager sees them: only plans of people on one of
 * their own teams, in their organization, that the person has chosen to share
 * and that are still open. Access is checked on every read and write, inside
 * the write's transaction, so turning sharing off (or moving the person to
 * another team) takes effect on the manager's next request.
 *
 * Managers see the plan, its goals, actions, notes and check-ins, and the
 * person's name (their code in pseudonymous mode). Never the person's email,
 * the plan's private link or how it was handed over. Plans are never joined
 * to survey data.
 */
import { and, asc, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { devGoal, devNote, devPlan, managerTeam, organization, person, team } from "@/db/schema";
import { getPlan, NOTE_MAX } from "./dev-plans";
import { personLabel } from "./pseudonyms";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** The plans this manager may see right now. */
function visibleTo(db: Db | Tx, orgId: string, userId: string): SQL {
  const myTeams = db
    .select({ id: team.id })
    .from(managerTeam)
    .innerJoin(team, and(eq(team.id, managerTeam.teamId), eq(team.orgId, orgId)))
    .where(eq(managerTeam.userId, userId));
  // Still on the team they shared with: moving team stops sharing.
  const stillOnSharedTeam = sql`exists (
    select 1 from "person" p
    where p.id = "dev_plan"."person_id" and p.org_id = "dev_plan"."org_id" and p.team_id = "dev_plan"."shared_team_id"
  )`;
  return and(
    eq(devPlan.orgId, orgId),
    eq(devPlan.sharedWithManager, true),
    eq(devPlan.status, "open"),
    inArray(devPlan.sharedTeamId, myTeams),
    stillOnSharedTeam,
  )!;
}

/** Shared plans of people on the manager's teams, by person. */
export async function listTeamPlans(db: Db, orgId: string, userId: string) {
  const rows = await db
    .select({ id: devPlan.id, title: devPlan.title, person: personLabel, team: team.name, nextCheckInOn: devPlan.nextCheckInOn, rhythm: devPlan.checkInRhythm })
    .from(devPlan)
    .innerJoin(person, eq(person.id, devPlan.personId))
    .innerJoin(organization, eq(organization.id, devPlan.orgId))
    .leftJoin(team, eq(team.id, person.teamId))
    .where(visibleTo(db, orgId, userId))
    .orderBy(asc(personLabel), asc(devPlan.title));
  return rows.map(({ rhythm, ...p }) => ({ ...p, nextCheckInOn: rhythm === "none" ? null : p.nextCheckInOn }));
}

/** One shared plan, or null when the manager may not see it (now). */
export async function getTeamPlan(db: Db, orgId: string, userId: string, planId: string) {
  const [ok] = await db
    .select({ id: devPlan.id })
    .from(devPlan)
    .where(and(eq(devPlan.id, planId), visibleTo(db, orgId, userId)));
  if (!ok) return null;
  const plan = await getPlan(db, orgId, planId);
  if (!plan) return null;
  return {
    id: plan.id,
    title: plan.title,
    reviewOn: plan.reviewOn,
    createdAt: plan.createdAt,
    checkInRhythm: plan.checkInRhythm,
    nextCheckInOn: plan.nextCheckInOn,
    // In pseudonymous mode the job title could give the person away in a small team.
    person: { name: plan.person.name, jobTitle: plan.person.pseudonymous ? null : plan.person.jobTitle, team: plan.person.team },
    goals: plan.goals,
    notes: plan.notes,
    checkIns: plan.checkIns,
  };
}

export type ManagerChange = "ok" | "not-found";

/** Run a write while holding the plan's row, after checking access again. */
async function withVisiblePlan(db: Db, orgId: string, userId: string, planId: string, write: (tx: Tx) => Promise<ManagerChange>) {
  return db.transaction(async (tx) => {
    const [plan] = await tx
      .select({ id: devPlan.id })
      .from(devPlan)
      .where(and(eq(devPlan.id, planId), visibleTo(tx, orgId, userId)))
      .for("update");
    if (!plan) return "not-found" as const;
    return write(tx);
  });
}

/** A check-in note from the manager. */
export async function addManagerNote(db: Db, orgId: string, userId: string, planId: string, text: string): Promise<ManagerChange> {
  return withVisiblePlan(db, orgId, userId, planId, async (tx) => {
    await tx.insert(devNote).values({ planId, author: "manager", text: text.slice(0, NOTE_MAX) });
    return "ok";
  });
}

/** The manager's view of a goal's level (1-5), or null to clear it. */
export async function setManagerLevel(db: Db, orgId: string, userId: string, planId: string, goalId: string, level: number | null): Promise<ManagerChange> {
  if (level !== null && !(Number.isInteger(level) && level >= 1 && level <= 5)) return "not-found";
  return withVisiblePlan(db, orgId, userId, planId, async (tx) => {
    const updated = await tx
      .update(devGoal)
      .set({ managerLevel: level })
      .where(and(eq(devGoal.id, goalId), eq(devGoal.planId, planId)))
      .returning({ id: devGoal.id });
    return updated.length ? "ok" : "not-found";
  });
}
