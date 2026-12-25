/** Demo organizations against a real Postgres (skipped without DATABASE_URL). */
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { sampleSurveyName } from "@/db/sample-survey";
import { linksView } from "@/lib/report/links";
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
import { isThin } from "@/lib/succession/pools";
import { sampleCohortName, sampleCohortPeople, sampleReviews, sampleRoles } from "@/db/sample-data";
import { listMoves } from "./calibration";
import { getCohortRollup, getManagerCohortRollup, listCohorts, listManagerCohorts } from "./cohorts";
import { list360s } from "./feedback";
import { get360Results } from "./feedback-results";
import { get360Comparison } from "./reruns";
import { listRoleProfiles } from "./role-profiles";
import { EXAMPLE_PROFILES } from "@/lib/roles/examples";
import { listManagerRoles, listRoles } from "./succession";
import { listPools } from "./talent-pools";
import { getGrid } from "./talent-grid";
import { getManagerReview, getReview, listManagerReviews, listReviews } from "./talent-reviews";
import { sampleCodes, sampleEarlierReview, sampleFairnessField, sampleQuarterlyPulse, sampleSecondChange } from "@/db/sample-data";
import { getCodeCounts } from "./access-codes";
import { getFairnessCheck } from "./fairness-check";
import { getImpact } from "./impact";
import { getTeamImpact } from "./team-impact";

const hasDb = Boolean(process.env.DATABASE_URL);

// Each test makes a whole demo organization, which takes several seconds on a busy CI runner.
describe.skipIf(!hasDb)("demo organizations (database)", { timeout: 60_000 }, () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const userIds: string[] = [];

  afterAll(async () => {
    if (!hasDb) return;
    const rows = await db.select({ orgId: user.organizationId }).from(user).where(inArray(user.id, userIds));
    const orgIds = rows.flatMap((r) => (r.orgId ? [r.orgId] : []));
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  }, 60_000);

  async function demoUser(createdAt = new Date()) {
    const id = crypto.randomUUID();
    userIds.push(id);
    await db.insert(user).values({ id, name: "Anonymous", email: `temp-${id}@demo.talentz.invalid`, isAnonymous: true, createdAt });
    return id;
  }

  it("includes a larger survey that shows which themes move with engagement", async () => {
    const orgId = await setUpDemoOrg(db, await demoUser());
    const survey = (await listAssessments(db, orgId!)).find((a) => a.name === sampleSurveyName)!;
    const results = await getResults(db, orgId!, survey.id);
    if (results?.state !== "ready") throw new Error("not ready");
    expect(results.responses).toBe(48);
    const view = linksView(results.links!, results.scores.competencies)!;
    expect(view.outcome.name).toBe("Engagement");
    expect(view.rows[0]).toMatchObject({ name: "Growth", level: "close", start: true });
    expect(view.rows.some((r) => r.level === "unclear")).toBe(true);
  });

  it("gives a visitor a sample assessment with results and a saved plan", async () => {
    await syncBundledTemplates(db);
    const orgId = await setUpDemoOrg(db, await demoUser());
    const [a] = await db.select().from(assessment).where(and(eq(assessment.orgId, orgId), eq(assessment.name, sampleAssessmentName)));
    const results = await getResults(db, orgId, a.id);
    expect(results.state).toBe("ready");
    // 7 by email link and 4 by access code.
    expect(results.state === "ready" && results.responses).toBe(11);
    // The dashboard list counts the same responses.
    expect((await listAssessments(db, orgId)).find((x) => x.id === a.id)?.responses).toBe(11);
    expect((await getSavedPlan(db, orgId, a.id))?.content.items.length).toBeGreaterThan(0);
  });

  it("counts a new visitor once they have an organization", async () => {
    await syncBundledTemplates(db);
    const id = await demoUser();
    // Other test files add demo visitors to the same database, so count in one unchanging view of it.
    await db.transaction(
      async (tx) => {
        const own = tx as unknown as typeof db;
        const before = await recentDemoCount(own);
        await setUpDemoOrg(own, id);
        expect(await recentDemoCount(own)).toBe(before + 1);
      },
      { isolationLevel: "repeatable read" },
    );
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
    const c = (await listTeamChanges(db, orgId, me)).find((x) => x.name === sampleChange.name)!;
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
    const [c] = await db.select().from(change).where(and(eq(change.orgId, orgId), eq(change.name, sampleChange.name)));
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
  it("gives a visitor 360s with reruns, a cohort, three talent reviews (one being calibrated), and a succession plan", async () => {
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
      [sampleEarlierReview.name, "closed"],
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
    expect((await listRoleProfiles(db, orgId)).map((r) => r.title)).toEqual(EXAMPLE_PROFILES.map((p) => p.title).sort());
    const pools = await listPools(db, orgId);
    expect(pools.map((p) => [p.name, isThin(p.counts, p.readyAim)])).toEqual([["Future department heads", true], ["Future team leads", false]]);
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

  it("gives a visitor a year of impact, a used code sheet and a fairness gap worth a look", async () => {
    await syncBundledTemplates(db);
    const orgId = await setUpDemoOrg(db, await demoUser());
    const impact = await getImpact(db, orgId, {});
    const pulse = impact.series.find((s) => s.kind === "survey" && s.title === sampleQuarterlyPulse.name);
    expect(pulse?.points).toHaveLength(sampleQuarterlyPulse.rounds.length);
    expect(pulse!.points[pulse!.points.length - 1].value).toBeGreaterThan(pulse!.points[0].value);
    expect(impact.series.filter((s) => s.kind === "readiness").map((s) => [s.title, s.points.length])).toEqual(
      expect.arrayContaining([[sampleSecondChange.change.name, 2], [sampleChange.name, 1]]),
    );
    expect(impact.series.find((s) => s.kind === "adoption" && s.title === sampleSecondChange.measure.name)?.points).toHaveLength(sampleSecondChange.values.length);
    expect(impact.series.find((s) => s.kind === "review")?.points.length).toBeGreaterThanOrEqual(2);
    expect(impact.series.find((s) => s.kind === "bench")?.points.length).toBeGreaterThanOrEqual(12);
    expect(impact.groups).toEqual(expect.arrayContaining(["Operations", "Sales"]));

    const [teamPulse] = await db.select({ id: assessment.id }).from(assessment).where(and(eq(assessment.orgId, orgId), eq(assessment.name, sampleAssessmentName)));
    expect(await getCodeCounts(db, orgId, teamPulse.id)).toEqual({ codes: sampleCodes.made, used: sampleCodes.used });

    const earlier = (await listReviews(db, orgId)).find((r) => r.name === sampleEarlierReview.name)!;
    const check = await getFairnessCheck(db, orgId, earlier.id);
    const pattern = check?.groupings.find((g) => g.name === sampleFairnessField.name);
    expect(pattern?.rows?.map((r) => [r.group, r.people, r.shares.highPotential])).toEqual([
      ["Full time", 5, 80],
      ["Part time", 5, 20],
    ]);
  });

  it("shows the sample manager their team over time", async () => {
    await syncBundledTemplates(db);
    const userId = await demoUser();
    const orgId = await setUpDemoOrg(db, userId, "manager");
    const [ops] = await getTeamImpact(db, orgId, userId, {});
    expect(ops.name).toBe("Operations");
    expect(ops.series.find((s) => s.title === sampleQuarterlyPulse.name)?.points).toHaveLength(sampleQuarterlyPulse.rounds.length);
  });
});
