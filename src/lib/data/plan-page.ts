/**
 * The person's own plan page, reached from their private link. No sign-in:
 * the link's token is the only permission and is checked on every call. The
 * plan shows only once the person has read the plan notice (their consent,
 * recorded per plan with the date). Like dev-plans.ts, nothing here reads
 * survey data.
 */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { placementForPerson } from "./talent-settings";
import { devAction, devGoal, devNote, devPlan, organization, person } from "@/db/schema";
import { hashToken, looksLikeToken } from "@/lib/invites/token";
import { listCheckIns } from "./check-ins";
import { NOTE_MAX } from "./dev-plans";

export type PlanLink =
  | { state: "invalid" }
  | {
      state: "open";
      planId: string;
      orgName: string;
      personName: string;
      privacy: { contact: string | null; policyUrl: string | null };
      planMonths: number;
      sharesPlacement: boolean;
      /** Names of the organization's optional fairness fields, for the notice. Never the person's values. */
      fairnessFields: string[];
      noticeAcceptedAt: Date | null;
      sharedWithManager: boolean;
      hasManager: boolean;
    };

/** What a private plan link opens. A closed or deleted plan's link doesn't work. */
export async function lookUpPlanLink(db: Db, token: string): Promise<PlanLink> {
  if (!looksLikeToken(String(token))) return { state: "invalid" };
  const [row] = await db
    .select({
      planId: devPlan.id,
      status: devPlan.status,
      noticeAcceptedAt: devPlan.noticeAcceptedAt,
      sharedWithManager: sql<boolean>`(${devPlan.sharedWithManager} and ${devPlan.sharedTeamId} is not distinct from ${person.teamId})`,
      orgName: organization.name,
      privacyContact: organization.privacyContact,
      privacyPolicyUrl: organization.privacyPolicyUrl,
      planMonths: organization.retentionPlanMonths,
      sharesPlacement: organization.sharePlacementWithPerson,
      fairnessFields: sql<string[]>`coalesce((select array_agg(f.name order by f.created_at) from "fairness_field" f where f.org_id = "dev_plan"."org_id"), '{}')`,
      personName: person.name,
      // Written out in full: inside a subquery Drizzle leaves column names unqualified.
      hasManager: sql<boolean>`exists (
        select 1 from "manager_team" mt join "team" t on t.id = mt.team_id
        where t.id = "person"."team_id" and t.org_id = "dev_plan"."org_id"
      )`,
    })
    .from(devPlan)
    .innerJoin(person, and(eq(person.id, devPlan.personId), eq(person.orgId, devPlan.orgId)))
    .innerJoin(organization, eq(organization.id, devPlan.orgId))
    .where(eq(devPlan.linkTokenHash, hashToken(String(token))));
  if (!row || row.status !== "open") return { state: "invalid" };
  return {
    state: "open",
    planId: row.planId,
    orgName: row.orgName,
    personName: row.personName,
    privacy: { contact: row.privacyContact, policyUrl: row.privacyPolicyUrl },
    planMonths: row.planMonths,
    sharesPlacement: row.sharesPlacement,
    fairnessFields: row.fairnessFields ?? [],
    noticeAcceptedAt: row.noticeAcceptedAt,
    sharedWithManager: Boolean(row.sharedWithManager),
    hasManager: Boolean(row.hasManager),
  };
}

/** The open plan for a link whose notice has been read, or null. */
async function openPlan(db: Db, token: string) {
  const link = await lookUpPlanLink(db, token);
  return link.state === "open" && link.noticeAcceptedAt ? link : null;
}

export type PersonPlan = NonNullable<Awaited<ReturnType<typeof getPersonPlan>>>;

/** The plan as the person sees it. Null until they have read the notice. */
export async function getPersonPlan(db: Db, token: string) {
  const link = await openPlan(db, token);
  if (!link) return null;
  const [plan] = await db
    .select({
      title: devPlan.title,
      reviewOn: devPlan.reviewOn,
      createdAt: devPlan.createdAt,
      nextCheckInOn: devPlan.nextCheckInOn,
      rhythm: devPlan.checkInRhythm,
      orgId: devPlan.orgId,
      personId: devPlan.personId,
    })
    .from(devPlan)
    .where(eq(devPlan.id, link.planId));
  const goals = await db.select().from(devGoal).where(eq(devGoal.planId, link.planId)).orderBy(asc(devGoal.position), asc(devGoal.createdAt));
  const actions = await db
    .select({ id: devAction.id, goalId: devAction.goalId, text: devAction.text, kind: devAction.kind, dueOn: devAction.dueOn, status: devAction.status })
    .from(devAction)
    .innerJoin(devGoal, eq(devGoal.id, devAction.goalId))
    .where(eq(devGoal.planId, link.planId))
    .orderBy(asc(devAction.position), asc(devAction.createdAt));
  const notes = await db
    .select({ id: devNote.id, author: devNote.author, text: devNote.text, createdAt: devNote.createdAt })
    .from(devNote)
    .where(eq(devNote.planId, link.planId))
    .orderBy(asc(devNote.createdAt));
  const checkIns = await listCheckIns(db, link.planId);
  // Only when the organization shares placements with people (off by default).
  const talent = await placementForPerson(db, plan.orgId, plan.personId);
  return {
    ...link,
    talent,
    title: plan.title,
    reviewOn: plan.reviewOn,
    startedOn: plan.createdAt.toISOString().slice(0, 10),
    nextCheckInOn: plan.rhythm === "none" ? null : plan.nextCheckInOn,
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
      actions: actions.filter((a) => a.goalId === g.id).map((a) => ({ id: a.id, text: a.text, kind: a.kind, dueOn: a.dueOn, status: a.status })),
    })),
  };
}

export type PageChange = "ok" | "invalid" | "not-found";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Run a change for the plan behind a link, holding that plan's row so a close
 * or a new link can't slip in between the check and the write. `needsNotice`
 * is false only for reading the notice itself.
 */
async function withLinkedPlan(
  db: Db,
  token: string,
  needsNotice: boolean,
  change: (tx: Tx, plan: { id: string; noticeAcceptedAt: Date | null; linkKind: string | null }) => Promise<PageChange>,
): Promise<PageChange> {
  if (!looksLikeToken(String(token))) return "invalid";
  return db.transaction(async (tx) => {
    const [plan] = await tx
      .select({ id: devPlan.id, noticeAcceptedAt: devPlan.noticeAcceptedAt, linkKind: devPlan.linkKind })
      .from(devPlan)
      .where(and(eq(devPlan.linkTokenHash, hashToken(String(token))), eq(devPlan.status, "open")))
      .for("update");
    if (!plan || (needsNotice && !plan.noticeAcceptedAt)) return "invalid";
    return change(tx, plan);
  });
}

/** The person has read the notice: record the date (and how the link was given), once, and open the plan. */
export async function acceptPlanNotice(db: Db, token: string, now = new Date()): Promise<PageChange> {
  return withLinkedPlan(db, token, false, async (tx, plan) => {
    if (!plan.noticeAcceptedAt) {
      await tx.update(devPlan).set({ noticeAcceptedAt: now, noticeAcceptedVia: plan.linkKind ?? "email" }).where(eq(devPlan.id, plan.id));
    }
    return "ok";
  });
}

/** The person's own view of a goal's level (1-5), or null to clear it. */
export async function setSelfLevel(db: Db, token: string, goalId: string, level: number | null): Promise<PageChange> {
  if (level !== null && !(Number.isInteger(level) && level >= 1 && level <= 5)) return "not-found";
  return withLinkedPlan(db, token, true, async (tx, plan) => {
    const updated = await tx
      .update(devGoal)
      .set({ selfLevel: level })
      .where(and(eq(devGoal.id, goalId), eq(devGoal.planId, plan.id)))
      .returning({ id: devGoal.id });
    return updated.length ? "ok" : "not-found";
  });
}

/** Mark an action done, or not done (back to in progress). */
export async function setActionDone(db: Db, token: string, actionId: string, done: boolean): Promise<PageChange> {
  return withLinkedPlan(db, token, true, async (tx, plan) => {
    const inPlan = tx.select({ id: devGoal.id }).from(devGoal).where(eq(devGoal.planId, plan.id));
    const updated = await tx
      .update(devAction)
      .set({ status: done ? "done" : "in_progress" })
      .where(and(eq(devAction.id, actionId), inArray(devAction.goalId, inPlan)))
      .returning({ id: devAction.id });
    return updated.length ? "ok" : "not-found";
  });
}

/** A check-in note from the person. */
export async function addPersonNote(db: Db, token: string, text: string): Promise<PageChange> {
  return withLinkedPlan(db, token, true, async (tx, plan) => {
    await tx.insert(devNote).values({ planId: plan.id, author: "person", text: text.slice(0, NOTE_MAX) });
    return "ok";
  });
}

/** Turn sharing with the manager on or off. Takes effect on their next request. */
export async function setSharing(db: Db, token: string, on: boolean, now = new Date()): Promise<PageChange> {
  return withLinkedPlan(db, token, true, async (tx, plan) => {
    // Sharing covers the managers of the team the person is on now.
    const [who] = await tx
      .select({ teamId: person.teamId })
      .from(devPlan)
      .innerJoin(person, eq(person.id, devPlan.personId))
      .where(eq(devPlan.id, plan.id));
    await tx
      .update(devPlan)
      .set({ sharedWithManager: on, sharedTeamId: on ? (who?.teamId ?? null) : null, sharingChangedAt: now })
      .where(eq(devPlan.id, plan.id));
    return "ok";
  });
}
