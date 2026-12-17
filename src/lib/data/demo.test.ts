/** Demo organizations against a real Postgres (skipped without DATABASE_URL). */
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { sampleAssessmentName, sampleChange, samplePlan } from "@/db/sample-data";
import { assessment, change, organization, user } from "@/db/schema";
import { syncBundledTemplates } from "@/templates/sync";
import { listAssessments } from "./assessments";
import { actionCounts, goalProgress } from "@/lib/dev-plans/progress";
import { deleteOldDemos, recentDemoCount, setUpDemoOrg } from "./demo";
import { listTeamPlans } from "./manager-plans";
import { getTeamChange, listTeamChanges } from "./team-changes";
import { getTeamResults, teamAssessments } from "./team-results";
import { getPlan, listPlans } from "./dev-plans";
import { getSavedPlan } from "./plan";
import { getReadinessOverTime, hasReadinessView } from "./readiness";
import { listStakeholders } from "./stakeholders";
import { listMeasures } from "./adoption";
import { getSavedChangePlan } from "./change-plan";
import { getChangeReport } from "./change-report";
import { getResults } from "./results";
import { sampleCohortName, sampleCohortPeople, sampleReviews, sampleRoles } from "@/db/sample-data";
import { listMoves } from "./calibration";
import { getCohortRollup, getManagerCohortRollup, listCohorts, listManagerCohorts } from "./cohorts";
import { list360s } from "./feedback";
import { get360Results } from "./feedback-results";
import { get360Comparison } from "./reruns";
import { listManagerRoles, listRoles } from "./succession";
import { getGrid } from "./talent-grid";
import { getManagerReview, getReview, listManagerReviews, listReviews } from "./talent-reviews";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("demo organizations (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const userIds: string[] = [];

  afterAll(async () => {
    if (!hasDb) return;
    const rows = await db.select({ orgId: user.organizationId }).from(user).where(inArray(user.id, userIds));
    const orgIds = rows.flatMap((r) => (r.orgId ? [r.orgId] : []));
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  async function demoUser(createdAt = new Date()) {
    const id = crypto.randomUUID();
    userIds.push(id);
    await db.insert(user).values({ id, name: "Anonymous", email: `temp-${id}@demo.talentz.invalid`, isAnonymous: true, createdAt });
    return id;
  }

  it("gives a visitor a sample assessment with results and a saved plan", async () => {
    await syncBundledTemplates(db);
    const before = await recentDemoCount(db);
    const orgId = await setUpDemoOrg(db, await demoUser());
    const [a] = await db.select().from(assessment).where(and(eq(assessment.orgId, orgId), eq(assessment.name, sampleAssessmentName)));
    const results = await getResults(db, orgId, a.id);
    expect(results.state).toBe("ready");
    expect(results.state === "ready" && results.responses).toBe(7);
    // The dashboard list counts the same responses.
    expect((await listAssessments(db, orgId)).find((x) => x.id === a.id)?.responses).toBe(7);
    expect((await getSavedPlan(db, orgId, a.id))?.content.items.length).toBeGreaterThan(0);
    expect(await recentDemoCount(db)).toBe(before + 1);
  });

  it("gives a visitor a sample development plan with two check-ins and visible progress", async () => {
    await syncBundledTemplates(db);
    const orgId = await setUpDemoOrg(db, await demoUser());
    const plans = await listPlans(db, orgId);
    expect(plans).toHaveLength(2);
    const plan = (await getPlan(db, orgId, plans.find((p) => p.title === samplePlan.title)!.id))!;
    expect(plan.person.name).toBe(samplePlan.person.name);
    expect(plan.checkIns).toHaveLength(2);
    expect(plan.checkInRhythm).toBe("monthly");
    expect(plan.nextCheckInOn! > new Date().toISOString().slice(0, 10)).toBe(true);
    const progress = goalProgress(plan.goals, plan.checkIns, plan.createdAt.toISOString().slice(0, 10));
    expect(progress[0]).toMatchObject({ start: 2, latest: 3 });
    expect(actionCounts(plan.goals, new Date().toISOString().slice(0, 10))).toMatchObject({ total: 4, done: 2, overdue: 1 });
  });

  it("can set a visitor up as the sample manager, with team results, a change and one shared plan", async () => {
    await syncBundledTemplates(db);
    const me = await demoUser();
    const orgId = await setUpDemoOrg(db, me, "manager");
    const [row] = await db.select({ role: user.organizationRole, name: user.name }).from(user).where(eq(user.id, me));
    expect(row).toEqual({ role: "manager", name: "Sam Rivera" });
    // One shared plan of the two on their team.
    expect((await listTeamPlans(db, orgId, me)).map((p) => p.person)).toEqual(["Jordan Lee"]);
    // Team results from the closed readiness baseline.
    const surveys = await teamAssessments(db, orgId, me);
    expect(surveys.length).toBeGreaterThan(0);
    const results = await getTeamResults(db, orgId, me, surveys[0].id);
    expect(results).toMatchObject({ state: "ready", teams: [{ name: "Operations", state: "ready" }] });
    // The change, with one action owned by the manager and no stakeholder data.
    const [c] = await listTeamChanges(db, orgId, me);
    const view = (await getTeamChange(db, orgId, me, c.id))!;
    expect(view.teams[0].rounds[0]).toMatchObject({ label: "Baseline", state: "ready" });
    expect(view.actions).toHaveLength(1);
    // Practitioner demos have the same teams and plans, with no manager.
    const other = await setUpDemoOrg(db, await demoUser());
    expect(await db.select({ id: user.id }).from(user).where(and(eq(user.organizationId, other), eq(user.organizationRole, "manager")))).toEqual([]);
  });

  it("gives a visitor a sample change whose readiness moved between two rounds", async () => {
    await syncBundledTemplates(db);
    const orgId = await setUpDemoOrg(db, await demoUser());
    const [c] = await db.select().from(change).where(eq(change.orgId, orgId));
    expect(c.name).toBe(sampleChange.name);
    const over = await getReadinessOverTime(db, orgId, c.id);
    expect(over.rounds.map((r) => [r.label, r.state, r.responses])).toEqual([
      ["Baseline", "ready", 11],
      ["Mid-point", "ready", 11],
    ]);
    const step = over.steps[0];
    if (step.state !== "ready") throw new Error("The sample step should show.");
    expect(step.rows.map((r) => r.name)).toEqual([
      "Understanding why",
      "Belief in the change",
      "Ability and support",
      "Leadership backing",
      "Capacity",
    ]);
    expect(step.overall.change).toBeGreaterThan(0);
    expect(await hasReadinessView(db, orgId, over.rounds[0].id)).toBe(true);
    // The baseline is closed, so its results are frozen on first read.
    const baseline = await getResults(db, orgId, over.rounds[0].id);
    expect(baseline.state === "ready" && baseline.groups.map((g) => [g.name, g.shown])).toEqual([
      ["Operations", true],
      ["Sales", true],
    ]);
    expect(baseline.state === "ready" && baseline.frozenAt).toBeTruthy();
    // A stakeholder map by role, with one move.
    const map = (await listStakeholders(db, orgId, c.id))!;
    expect(map).toHaveLength(5);
    // Two adoption measures over time, below target.
    const measures = (await listMeasures(db, orgId, c.id))!;
    expect(measures.map((m) => [m.name, m.values.length, m.values.at(-1)!.value < m.target!])).toEqual([
      ["Teams using the new rota", 4, true],
      ["Shift swaps made in the system", 4, true],
    ]);
    // A saved change plan drawn from the latest readiness round.
    const plan = (await getSavedChangePlan(db, orgId, c.id))!;
    expect(plan.content.items.map((i) => i.title)).toEqual(expect.arrayContaining(["Win support from Sales director", "Lift teams using the new rota"]));
    expect(plan.content.items.some((i) => i.detail?.includes("Mid-point round"))).toBe(true);
    expect(map.filter((s) => s.previous)).toEqual([expect.objectContaining({ name: "Head of Operations", support: 4, previous: expect.objectContaining({ support: 3 }) })]);
    // The change report is ready to show, with the private map and actions about named people left out.
    const report = (await getChangeReport(db, orgId, c.id))!;
    expect(report.latest?.round).toBe("Mid-point");
    expect(report.adoption).toHaveLength(2);
    expect(report.stakeholders).toBeNull();
    expect(report.plan?.leftOut).toBeGreaterThan(0);
    expect(JSON.stringify(report)).not.toContain("Sales director");
  });

  it("deletes demo visitors and their organizations after a day, and nobody else", async () => {
    const oldId = await demoUser(new Date(Date.now() - 25 * 3_600_000));
    const oldOrg = await setUpDemoOrg(db, oldId);
    const freshId = await demoUser();
    const realId = crypto.randomUUID();
    userIds.push(realId);
    await db.insert(user).values({ id: realId, name: "Real", email: `${realId}@example.com`, createdAt: new Date(0) });

    expect(await deleteOldDemos(db)).toBeGreaterThanOrEqual(1);
    expect(await db.select().from(user).where(eq(user.id, oldId))).toEqual([]);
    expect(await db.select().from(organization).where(eq(organization.id, oldOrg))).toEqual([]);
    expect(await db.select({ id: user.id }).from(user).where(inArray(user.id, [freshId, realId]))).toHaveLength(2);
  });
  it("gives a visitor 360s with reruns, a cohort, two talent reviews with calibration, and a succession plan", async () => {
    await syncBundledTemplates(db);
    const orgId = await setUpDemoOrg(db, await demoUser());
    const threeSixties = await list360s(db, orgId);
    expect(threeSixties).toHaveLength(sampleCohortPeople.length * 2);
    const jordan = threeSixties.filter((x) => x.person === "Jordan Lee");
    for (const x of jordan) expect((await get360Results(db, orgId, x.id)).state).toBe("ready");
    const latest = jordan.find((x) => x.status === "closed" && x.createdAt.getTime() === Math.max(...jordan.map((j) => j.createdAt.getTime())))!;
    const change = await get360Comparison(db, orgId, latest.id);
    expect(change.state).toBe("ready");
    const [c] = await listCohorts(db, orgId);
    expect(c.name).toBe(sampleCohortName);
    const rollup = await getCohortRollup(db, orgId, c.id);
    expect(rollup.state).toBe("ready");

    const reviews = await listReviews(db, orgId);
    expect(reviews.map((r) => [r.name, r.status])).toEqual([
      [sampleReviews.second.name, "open"],
      [sampleReviews.first.name, "closed"],
    ]);
    expect(await listMoves(db, orgId, reviews[0].id)).toHaveLength(sampleReviews.moves.length);
    // Calibration shows the sample manager's proposal, though this demo has no manager account.
    const open = await getReview(db, orgId, reviews[0].id);
    const proposed = open?.placements.filter((p) => p.proposal);
    expect(proposed?.map((p) => p.person)).toEqual([sampleReviews.proposal.person]);
    expect(proposed?.[0].proposal).toMatchObject({ note: sampleReviews.proposal.note });
    const grid = await getGrid(db, orgId, reviews[0].id, { notes: false });
    expect(grid?.comparedWith?.name).toBe(sampleReviews.first.name);
    expect(grid?.placed).toBe(Object.keys(sampleReviews.placements).length);
    const roles = await listRoles(db, orgId);
    expect(roles.map((r) => r.title).sort()).toEqual(sampleRoles.map((r) => r.title).sort());
  });

  it("gives a manager visitor a proposal of their own and their team's succession", async () => {
    await syncBundledTemplates(db);
    const userId = await demoUser();
    const orgId = await setUpDemoOrg(db, userId, "manager");
    const [review] = await listManagerReviews(db, orgId, userId);
    const mine = await getManagerReview(db, orgId, userId, review.id);
    expect(mine?.placements.find((p) => p.person === sampleReviews.proposal.person)?.proposal).toBeTruthy();
    expect((await listManagerRoles(db, orgId, userId)).map((r) => r.title)).toContain("Operations manager");
    const cohorts = await listManagerCohorts(db, orgId, userId);
    expect(cohorts).toHaveLength(1);
    expect((await getManagerCohortRollup(db, orgId, userId, cohorts[0].id)).state).toBe("ready");
  });
});
