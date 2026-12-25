/**
 * Development plans: named on purpose, about one person on the people list.
 * Every function takes the practitioner's organization id and only reads or
 * changes rows in that organization. Nothing here reads survey invites,
 * responses or answers: a plan is never filled from survey results
 * (src/lib/data/dev-plans.test.ts checks the imports).
 */
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { devAction, devGoal, devNote, devPlan, organization, person, team, template } from "@/db/schema";
import type { ActionInput, GoalInput, PlanInput } from "@/lib/dev-plans/validate";
import { hashToken, newToken } from "@/lib/invites/token";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { followReviewDate, listCheckIns } from "./check-ins";
import { personEmail, personLabel } from "./pseudonyms";

export type PlanChange = { ok: true } | { ok: false; reason: "not-found" | "closed" };
const NOT_FOUND = { ok: false, reason: "not-found" } as const;
const CLOSED = { ok: false, reason: "closed" } as const;
const OK = { ok: true } as const;

/** Competency sets to pick goals from: the bundled competency templates and the organization's own. */
export async function listCompetencySets(db: Db, orgId: string) {
  const rows = await db
    .select({ name: template.name, content: template.content })
    .from(template)
    .where(and(eq(template.kind, "competency"), or(isNull(template.orgId), eq(template.orgId, orgId))))
    .orderBy(asc(template.name));
  return rows
    .map((r) => ({ name: r.name, competencies: r.content.competencies.map((c) => c.name).filter(Boolean) }))
    .filter((s) => s.competencies.length > 0);
}

// Written out in full: inside a subquery Drizzle leaves column names unqualified.
const goalCount = sql<number>`(select count(*)::int from "dev_goal" g where g.plan_id = "dev_plan"."id")`;

/** Every plan in the organization, open ones first. */
export async function listPlans(db: Db, orgId: string) {
  return db
    .select({
      id: devPlan.id,
      title: devPlan.title,
      status: devPlan.status,
      reviewOn: devPlan.reviewOn,
      personId: person.id,
      // The code in pseudonymous mode, and sorted by it, so the order says nothing about names.
      personName: personLabel,
      goals: goalCount,
    })
    .from(devPlan)
    .innerJoin(person, and(eq(person.id, devPlan.personId), eq(person.orgId, orgId)))
    .innerJoin(organization, eq(organization.id, devPlan.orgId))
    .where(eq(devPlan.orgId, orgId))
    .orderBy(desc(sql`${devPlan.status} = 'open'`), asc(personLabel), desc(devPlan.createdAt));
}

/** One person's plans. */
export async function listPlansForPerson(db: Db, orgId: string, personId: string) {
  return db
    .select({ id: devPlan.id, title: devPlan.title, status: devPlan.status, reviewOn: devPlan.reviewOn, goals: goalCount })
    .from(devPlan)
    .where(and(eq(devPlan.orgId, orgId), eq(devPlan.personId, personId)))
    .orderBy(desc(sql`${devPlan.status} = 'open'`), desc(devPlan.createdAt));
}

/** Start a plan for someone on this organization's people list. Returns its id, or null. */
export async function createPlan(db: Db, orgId: string, personId: string, input: PlanInput): Promise<string | null> {
  const [p] = await db.select({ id: person.id }).from(person).where(and(eq(person.id, personId), eq(person.orgId, orgId)));
  if (!p) return null;
  const [row] = await db.insert(devPlan).values({ orgId, personId, title: input.title, reviewOn: input.reviewOn }).returning({ id: devPlan.id });
  return row.id;
}

/** Start a plan that already has goals, all or nothing. Returns its id, or null if the person isn't on this organization's list. */
export async function createPlanWithGoals(db: Db, orgId: string, personId: string, input: PlanInput, goals: GoalInput[]): Promise<string | null> {
  return db.transaction(async (tx) => {
    const [p] = await tx.select({ id: person.id }).from(person).where(and(eq(person.id, personId), eq(person.orgId, orgId)));
    if (!p) return null;
    const [row] = await tx.insert(devPlan).values({ orgId, personId, title: input.title, reviewOn: input.reviewOn }).returning({ id: devPlan.id });
    if (goals.length) await tx.insert(devGoal).values(goals.map((g, position) => ({ planId: row.id, ...g, position })));
    return row.id;
  });
}

export type PlanView = NonNullable<Awaited<ReturnType<typeof getPlan>>>;

/**
 * Whether a plan is shared right now: the person turned sharing on and is
 * still on the team they were on when they did. Needs person joined.
 */
export const sharedNow = sql<boolean>`(${devPlan.sharedWithManager} and ${devPlan.sharedTeamId} is not distinct from ${person.teamId})`;

/** A plan with its person, goals and actions, or null if not in this organization. */
export async function getPlan(db: Db, orgId: string, planId: string) {
  const [plan] = await db
    .select({
      id: devPlan.id,
      title: devPlan.title,
      reviewOn: devPlan.reviewOn,
      status: devPlan.status,
      closedAt: devPlan.closedAt,
      createdAt: devPlan.createdAt,
      hasLink: sql<boolean>`${devPlan.linkTokenHash} is not null`,
      linkSentAt: devPlan.linkSentAt,
      linkKind: devPlan.linkKind,
      noticeAcceptedAt: devPlan.noticeAcceptedAt,
      noticeAcceptedVia: devPlan.noticeAcceptedVia,
      sharedWithManager: sharedNow,
      sharingChangedAt: devPlan.sharingChangedAt,
      checkInRhythm: devPlan.checkInRhythm,
      nextCheckInOn: devPlan.nextCheckInOn,
      // In pseudonymous mode `name` is the person's code and `email` is null.
      person: {
        id: person.id,
        name: personLabel,
        email: personEmail,
        code: person.code,
        pseudonymous: organization.pseudonymous,
        jobTitle: person.jobTitle,
        team: team.name,
      },
    })
    .from(devPlan)
    .innerJoin(person, and(eq(person.id, devPlan.personId), eq(person.orgId, orgId)))
    .innerJoin(organization, eq(organization.id, devPlan.orgId))
    .leftJoin(team, and(eq(team.id, person.teamId), eq(team.orgId, orgId)))
    .where(and(eq(devPlan.id, planId), eq(devPlan.orgId, orgId)));
  if (!plan) return null;
  const goals = await db
    .select()
    .from(devGoal)
    .where(eq(devGoal.planId, planId))
    .orderBy(asc(devGoal.position), asc(devGoal.createdAt));
  const actions = goals.length
    ? await db
        .select()
        .from(devAction)
        .where(
          inArray(
            devAction.goalId,
            goals.map((g) => g.id),
          ),
        )
        .orderBy(asc(devAction.position), asc(devAction.createdAt))
    : [];
  const notes = await db
    .select({ id: devNote.id, author: devNote.author, text: devNote.text, createdAt: devNote.createdAt })
    .from(devNote)
    .where(eq(devNote.planId, planId))
    .orderBy(asc(devNote.createdAt));
  const checkIns = await listCheckIns(db, planId);
  return {
    ...plan,
    notes,
    checkIns,
    goals: goals.map((g) => ({
      id: g.id,
      competency: g.competency,
      currentLevel: g.currentLevel,
      targetLevel: g.targetLevel,
      selfLevel: g.selfLevel,
      managerLevel: g.managerLevel,
      why: g.why,
      actions: actions
        .filter((a) => a.goalId === g.id)
        .map((a) => ({ id: a.id, text: a.text, kind: a.kind, dueOn: a.dueOn, status: a.status })),
    })),
  };
}

async function planState(db: Db, orgId: string, planId: string) {
  const [row] = await db
    .select({ status: devPlan.status })
    .from(devPlan)
    .where(and(eq(devPlan.id, planId), eq(devPlan.orgId, orgId)));
  return row?.status ?? null;
}

async function touch(db: Db, planId: string) {
  await db.update(devPlan).set({ updatedAt: new Date() }).where(eq(devPlan.id, planId));
}

/** The plan a goal belongs to, if it is in this organization. */
async function goalPlan(db: Db, orgId: string, goalId: string) {
  const [row] = await db
    .select({ planId: devPlan.id, status: devPlan.status })
    .from(devGoal)
    .innerJoin(devPlan, eq(devPlan.id, devGoal.planId))
    .where(and(eq(devGoal.id, goalId), eq(devPlan.orgId, orgId)));
  return row ?? null;
}

/** The plan an action belongs to, if it is in this organization. */
async function actionPlan(db: Db, orgId: string, actionId: string) {
  const [row] = await db
    .select({ planId: devPlan.id, status: devPlan.status })
    .from(devAction)
    .innerJoin(devGoal, eq(devGoal.id, devAction.goalId))
    .innerJoin(devPlan, eq(devPlan.id, devGoal.planId))
    .where(and(eq(devAction.id, actionId), eq(devPlan.orgId, orgId)));
  return row ?? null;
}

/** Change the title and review date. A closed plan can't be changed until it is reopened. */
export async function updatePlan(db: Db, orgId: string, planId: string, input: PlanInput): Promise<PlanChange> {
  const status = await planState(db, orgId, planId);
  if (!status) return NOT_FOUND;
  if (status === "closed") return CLOSED;
  const updated = await db
    .update(devPlan)
    .set({ title: input.title, reviewOn: input.reviewOn, updatedAt: new Date() })
    .where(and(eq(devPlan.id, planId), eq(devPlan.orgId, orgId), eq(devPlan.status, "open")))
    .returning({ id: devPlan.id });
  if (!updated.length) return CLOSED;
  await followReviewDate(db, orgId, planId, isoDay(new Date()));
  return OK;
}

/** Close or reopen a plan. */
export async function setPlanStatus(
  db: Db,
  orgId: string,
  planId: string,
  change: "close" | "reopen",
  now = new Date(),
): Promise<"ok" | "not-found" | "not-allowed"> {
  const status = await planState(db, orgId, planId);
  if (!status) return "not-found";
  if ((change === "close") !== (status === "open")) return "not-allowed";
  await db
    .update(devPlan)
    // Closing stops the person's link; after reopening, send them a new one.
    .set(
      change === "close"
        ? { status: "closed", closedAt: now, updatedAt: now, linkTokenHash: null }
        : { status: "open", closedAt: null, updatedAt: now },
    )
    .where(and(eq(devPlan.id, planId), eq(devPlan.orgId, orgId)));
  return "ok";
}

/** Delete a plan with its goals and actions. Returns the person's id, or null. */
export async function deletePlan(db: Db, orgId: string, planId: string): Promise<string | null> {
  const deleted = await db
    .delete(devPlan)
    .where(and(eq(devPlan.id, planId), eq(devPlan.orgId, orgId)))
    .returning({ personId: devPlan.personId });
  return deleted[0]?.personId ?? null;
}

export async function addGoal(db: Db, orgId: string, planId: string, input: GoalInput): Promise<PlanChange> {
  const status = await planState(db, orgId, planId);
  if (!status) return NOT_FOUND;
  if (status === "closed") return CLOSED;
  const [{ next }] = await db
    .select({ next: sql<number>`coalesce(max(${devGoal.position}) + 1, 0)::int` })
    .from(devGoal)
    .where(eq(devGoal.planId, planId));
  await db.insert(devGoal).values({ planId, ...input, position: next });
  await touch(db, planId);
  return OK;
}

export async function updateGoal(db: Db, orgId: string, goalId: string, input: GoalInput): Promise<PlanChange> {
  const plan = await goalPlan(db, orgId, goalId);
  if (!plan) return NOT_FOUND;
  if (plan.status === "closed") return CLOSED;
  await db.update(devGoal).set(input).where(eq(devGoal.id, goalId));
  await touch(db, plan.planId);
  return OK;
}

export async function deleteGoal(db: Db, orgId: string, goalId: string): Promise<PlanChange> {
  const plan = await goalPlan(db, orgId, goalId);
  if (!plan) return NOT_FOUND;
  if (plan.status === "closed") return CLOSED;
  await db.delete(devGoal).where(eq(devGoal.id, goalId));
  await touch(db, plan.planId);
  return OK;
}

export async function addAction(db: Db, orgId: string, goalId: string, input: ActionInput): Promise<PlanChange> {
  const plan = await goalPlan(db, orgId, goalId);
  if (!plan) return NOT_FOUND;
  if (plan.status === "closed") return CLOSED;
  const [{ next }] = await db
    .select({ next: sql<number>`coalesce(max(${devAction.position}) + 1, 0)::int` })
    .from(devAction)
    .where(eq(devAction.goalId, goalId));
  await db.insert(devAction).values({ goalId, ...input, position: next });
  await touch(db, plan.planId);
  return OK;
}

export async function updateAction(db: Db, orgId: string, actionId: string, input: ActionInput): Promise<PlanChange> {
  const plan = await actionPlan(db, orgId, actionId);
  if (!plan) return NOT_FOUND;
  if (plan.status === "closed") return CLOSED;
  await db.update(devAction).set(input).where(eq(devAction.id, actionId));
  await touch(db, plan.planId);
  return OK;
}

export async function deleteAction(db: Db, orgId: string, actionId: string): Promise<PlanChange> {
  const plan = await actionPlan(db, orgId, actionId);
  if (!plan) return NOT_FOUND;
  if (plan.status === "closed") return CLOSED;
  await db.delete(devAction).where(eq(devAction.id, actionId));
  await touch(db, plan.planId);
  return OK;
}

/**
 * A new private link for the person, replacing any earlier one (which stops
 * working). Only its hash is stored. Returns the token to email, once.
 */
export async function issuePlanLink(db: Db, orgId: string, planId: string, now = new Date(), kind: "email" | "copy" = "email") {
  const [row] = await db
    .select({ status: devPlan.status, email: person.email, name: person.name, orgName: organization.name })
    .from(devPlan)
    .innerJoin(person, and(eq(person.id, devPlan.personId), eq(person.orgId, orgId)))
    .innerJoin(organization, eq(organization.id, devPlan.orgId))
    .where(and(eq(devPlan.id, planId), eq(devPlan.orgId, orgId)));
  if (!row) return { ok: false, reason: "not-found" } as const;
  if (row.status === "closed") return { ok: false, reason: "closed" } as const;
  const token = newToken();
  await db
    .update(devPlan)
    .set({ linkTokenHash: hashToken(token), linkSentAt: now, linkKind: kind })
    .where(and(eq(devPlan.id, planId), eq(devPlan.orgId, orgId)));
  return { ok: true, token, email: row.email, name: row.name, orgName: row.orgName } as const;
}

export const NOTE_MAX = 2000;

/** A check-in note from a practitioner. */
export async function addPractitionerNote(db: Db, orgId: string, planId: string, text: string): Promise<PlanChange> {
  const status = await planState(db, orgId, planId);
  if (!status) return NOT_FOUND;
  if (status === "closed") return CLOSED;
  await db.insert(devNote).values({ planId, author: "practitioner", text });
  await touch(db, planId);
  return OK;
}

/** Plans, goals and actions for one person, for their data download. */
export async function plansForExport(db: Db, orgId: string, personId: string) {
  const plans = await db
    .select({ id: devPlan.id })
    .from(devPlan)
    .where(and(eq(devPlan.orgId, orgId), eq(devPlan.personId, personId)))
    .orderBy(asc(devPlan.createdAt));
  const out = [];
  for (const { id } of plans) {
    const p = await getPlan(db, orgId, id);
    if (!p) continue;
    out.push({
      title: p.title,
      status: p.status,
      reviewOn: p.reviewOn,
      startedOn: p.createdAt.toISOString().slice(0, 10),
      noticeReadOn: p.noticeAcceptedAt?.toISOString().slice(0, 10) ?? null,
      sharedWithManager: p.sharedWithManager,
      notes: p.notes.map((n) => ({ by: n.author, on: n.createdAt.toISOString().slice(0, 10), text: n.text })),
      checkInRhythm: p.checkInRhythm,
      nextCheckInOn: p.nextCheckInOn,
      checkIns: p.checkIns.map((c) => ({
        on: c.heldOn,
        note: c.note,
        levels: p.goals.filter((g) => g.id in c.levels).map((g) => ({ competency: g.competency, level: c.levels[g.id] })),
      })),
      goals: p.goals.map((g) => ({
        competency: g.competency,
        currentLevel: g.currentLevel,
        targetLevel: g.targetLevel,
        yourOwnView: g.selfLevel,
        why: g.why,
        actions: g.actions.map((a) => ({ text: a.text, kind: a.kind, dueOn: a.dueOn, status: a.status })),
      })),
    });
  }
  return out;
}
