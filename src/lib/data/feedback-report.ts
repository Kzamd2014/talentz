/**
 * The 360 report for the person (on their private link), for their manager
 * (only while the person shares it) and the turn of a gap into a
 * development plan goal. Figures come only from get360Results, so the floor,
 * rater-group and manager rules hold everywhere the report shows.
 *
 * Sharing follows development plans: it covers the managers of the team the
 * person was on when they shared, is checked on every request, and stops
 * when they turn it off or move team.
 */
import { and, desc, eq, inArray, isNotNull, or, type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, devGoal, devPlan, managerTeam, organization, person, team } from "@/db/schema";
import { buildReport, type FeedbackReport, goalFromRow } from "@/lib/feedback/report";
import { addGoal, createPlan } from "./dev-plans";
import { type FeedbackResults, get360Results } from "./feedback-results";
import { getSubjectPage } from "./feedback";
import { passesFloorWithManager } from "@/lib/privacy/floor";
import { personLabel } from "./pseudonyms";
import { type FeedbackComparison, get360Comparison } from "./reruns";

type Report = { results: Exclude<FeedbackResults, { state: "not-found" }>; report: FeedbackReport | null };

const withReport = (results: Exclude<FeedbackResults, { state: "not-found" }>): Report => ({
  results,
  report: results.state === "ready" ? buildReport(results) : null,
});

/** Sharing as it stands now: on, and the person still on the team they shared with. */
const sharedNow = sql<boolean>`(${assessment.reportSharedWithManager} and ${assessment.reportSharedTeamId} is not distinct from ${person.teamId} and ${person.teamId} is not null)`;

export type SubjectReport =
  | { state: "invalid" }
  | (Report & { state: "ok"; shared: boolean; hasOpenPlan: boolean; firstName: string; change: FeedbackComparison });

/** The person's report, from their private link. */
export async function getSubjectReport(db: Db, token: string): Promise<SubjectReport> {
  const page = await getSubjectPage(db, token);
  if (page.state !== "ok") return { state: "invalid" };
  const results = await get360Results(db, page.orgId, page.assessmentId);
  if (results.state === "not-found") return { state: "invalid" };
  const [row] = await db
    .select({ shared: sharedNow, personId: person.id })
    .from(assessment)
    .innerJoin(person, eq(person.id, assessment.subjectPersonId))
    .where(eq(assessment.id, page.assessmentId));
  const [plan, change] = await Promise.all([
    row ? openPlanOf(db, page.orgId, row.personId) : null,
    results.state === "ready" ? get360Comparison(db, page.orgId, page.assessmentId) : ({ state: "none" } as const),
  ]);
  return {
    change,
    state: "ok",
    shared: Boolean(row?.shared),
    hasOpenPlan: plan !== null,
    firstName: page.personName.split(/\s+/)[0] ?? page.personName,
    ...withReport(results),
  };
}

/** The person turns sharing with their manager on or off. Takes effect on the manager's next request. */
export async function setReportSharing(db: Db, token: string, on: boolean, now = new Date()): Promise<"ok" | "invalid"> {
  const page = await getSubjectPage(db, token);
  if (page.state !== "ok") return "invalid";
  const [who] = await db
    .select({ teamId: person.teamId })
    .from(assessment)
    .innerJoin(person, eq(person.id, assessment.subjectPersonId))
    .where(eq(assessment.id, page.assessmentId));
  await db
    .update(assessment)
    .set({ reportSharedWithManager: on, reportSharedTeamId: on ? (who?.teamId ?? null) : null, reportSharingChangedAt: now })
    .where(eq(assessment.id, page.assessmentId));
  return "ok";
}

/** 360s this manager may see right now. */
function visibleTo(db: Db, orgId: string, userId: string): SQL {
  const myTeams = db
    .select({ id: team.id })
    .from(managerTeam)
    .innerJoin(team, and(eq(team.id, managerTeam.teamId), eq(team.orgId, orgId)))
    .where(eq(managerTeam.userId, userId));
  return and(
    eq(assessment.orgId, orgId),
    eq(assessment.kind, "feedback_360"),
    eq(assessment.reportSharedWithManager, true),
    inArray(assessment.reportSharedTeamId, myTeams),
    sql`${person.teamId} is not distinct from ${assessment.reportSharedTeamId}`,
  )!;
}

/**
 * People who have shared a 360 report with a manager at any time. A manager
 * may have read it, so moving team or turning sharing off doesn't make their
 * figures unknown again: they stay out of every manager's roll-ups.
 */
export async function peopleEverShared(db: Db, orgId: string): Promise<Set<string>> {
  const rows = await db
    .selectDistinct({ id: person.id })
    .from(assessment)
    .innerJoin(person, and(eq(person.id, assessment.subjectPersonId), eq(person.orgId, orgId)))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.kind, "feedback_360"), or(eq(assessment.reportSharedWithManager, true), isNotNull(assessment.reportSharingChangedAt))));
  return new Set(rows.map((r) => r.id));
}

/** Shared 360 reports of people on the manager's teams. Names are codes in pseudonymous mode. */
export async function listSharedReports(db: Db, orgId: string, userId: string) {
  return db
    .select({ id: assessment.id, person: personLabel })
    .from(assessment)
    .innerJoin(person, and(eq(person.id, assessment.subjectPersonId), eq(person.orgId, orgId)))
    .innerJoin(organization, eq(organization.id, assessment.orgId))
    .where(visibleTo(db, orgId, userId))
    .orderBy(personLabel);
}

/** One shared report, or null when the manager may not see it now. */
export async function getSharedReport(db: Db, orgId: string, userId: string, assessmentId: string) {
  const [row] = await db
    .select({ id: assessment.id, person: personLabel })
    .from(assessment)
    .innerJoin(person, and(eq(person.id, assessment.subjectPersonId), eq(person.orgId, orgId)))
    .innerJoin(organization, eq(organization.id, assessment.orgId))
    .where(and(eq(assessment.id, assessmentId), visibleTo(db, orgId, userId)));
  if (!row) return null;
  const results = await get360Results(db, orgId, assessmentId);
  if (results.state === "not-found") return null;
  return { person: row.person, ...withReport(forManager(results)) };
}

/**
 * The manager may have been one of the raters, so they could take their own
 * answers out of a figure. They see All raters only (no group columns), and a
 * competency only where every statement had 6 or more ratings, so what is
 * left after their own is still 5 or more. No comment themes.
 */
export function forManager(results: Exclude<FeedbackResults, { state: "not-found" }>): Exclude<FeedbackResults, { state: "not-found" }> {
  if (results.state !== "ready") return results;
  const competencies = results.all.competencies.map((c) =>
    c.items.some((i) => !i.suppressed && !passesFloorWithManager(i.rated)) ? { ...c, mean: null, gap: null } : c,
  );
  // No comment themes either: a manager who commented knows whether their own comment is in a theme, so a count tells them about the other few.
  return { ...results, groups: [], themes: [], all: { ...results.all, competencies } };
}

async function openPlanOf(db: Db, orgId: string, personId: string) {
  const [plan] = await db
    .select({ id: devPlan.id })
    .from(devPlan)
    .where(and(eq(devPlan.orgId, orgId), eq(devPlan.personId, personId), eq(devPlan.status, "open")))
    .orderBy(desc(devPlan.createdAt))
    .limit(1);
  return plan ?? null;
}

export type GoalResult = { ok: true; added: boolean } | { ok: false; reason: "not-found" | "not-ready" | "no-plan" };

/**
 * Turn a 360 competency into a goal on the person's open development plan:
 * only all raters' average and the target carry over. A practitioner may
 * start a plan if there is none; the person may not. Adding the same
 * competency twice does nothing.
 */
export async function addGoalFrom360(
  db: Db,
  orgId: string,
  assessmentId: string,
  competencyId: string,
  opts: { createPlan: boolean },
): Promise<GoalResult> {
  const [owned] = await db
    .select({ personId: assessment.subjectPersonId })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId), eq(assessment.kind, "feedback_360")));
  if (!owned?.personId) return { ok: false, reason: "not-found" };
  const results = await get360Results(db, orgId, assessmentId);
  if (results.state !== "ready") return { ok: false, reason: "not-ready" };
  const row = buildReport(results).rows.find((r) => r.competencyId === competencyId);
  const goal = row ? goalFromRow(row) : null;
  if (!goal) return { ok: false, reason: "not-found" };

  let plan = await openPlanOf(db, orgId, owned.personId);
  if (!plan) {
    if (!opts.createPlan) return { ok: false, reason: "no-plan" };
    const id = await createPlan(db, orgId, owned.personId, { title: "Development plan", reviewOn: null });
    if (!id) return { ok: false, reason: "not-found" };
    plan = { id };
  }
  const [already] = await db
    .select({ id: devGoal.id })
    .from(devGoal)
    .where(and(eq(devGoal.planId, plan.id), eq(devGoal.competency, goal.competency), eq(devGoal.why, goal.why)));
  if (already) return { ok: true, added: false };
  const added = await addGoal(db, orgId, plan.id, goal);
  return added.ok ? { ok: true, added: true } : { ok: false, reason: "no-plan" };
}

/** For the person's page: the same, from their private link, never starting a plan. */
export async function addGoalFromSubjectLink(db: Db, token: string, competencyId: string): Promise<GoalResult> {
  const page = await getSubjectPage(db, token);
  if (page.state !== "ok") return { ok: false, reason: "not-found" };
  return addGoalFrom360(db, page.orgId, page.assessmentId, competencyId, { createPlan: false });
}

/**
 * For a 360 rerun: the person's open development plan and its goals'
 * competencies, so the practitioner can go and record how far each goal moved.
 * Practitioner pages only.
 */
export async function planFor360(db: Db, orgId: string, assessmentId: string): Promise<{ id: string; goals: string[] } | null> {
  const [owned] = await db
    .select({ personId: assessment.subjectPersonId })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId), eq(assessment.kind, "feedback_360")));
  if (!owned?.personId) return null;
  const plan = await openPlanOf(db, orgId, owned.personId);
  if (!plan) return null;
  const goals = await db
    .select({ competency: devGoal.competency })
    .from(devGoal)
    .where(eq(devGoal.planId, plan.id))
    .orderBy(devGoal.position, devGoal.createdAt);
  return { id: plan.id, goals: [...new Set(goals.map((g) => g.competency))] };
}
