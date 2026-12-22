/**
 * Impact figures against a real Postgres (skipped without DATABASE_URL;
 * always runs in CI): only frozen, floor-passing snapshots are read, a group
 * filter only uses groups a snapshot showed, organizations are kept apart,
 * and bench strength is saved as counts.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { adoptionMeasure, adoptionValue, assessment, benchSnapshot, change, keyRole, organization, person, successor, talentPlacement, talentReview } from "@/db/schema";
import type { Scores } from "@/lib/scoring/score";
import { getImpact, saveBenchSnapshot, saveMonthlyBenchSnapshot } from "./impact";
import { RESULTS_VERSION } from "./results";
import { closeReview } from "./talent-reviews";

const hasDb = Boolean(process.env.DATABASE_URL);
const DAY = 86_400_000;

function scores(mean: number, responses = 8): Scores {
  return {
    responses,
    overall: { mean, rated: responses, dontKnow: 0, distribution: [0, 0, 0, responses, 0] },
    competencies: [{ competencyId: "c1", name: "Trust", target: 4, mean: mean + 0.1, gap: 0, rated: responses, dontKnow: 0, distribution: [0, 0, 0, responses, 0], items: [] }],
  };
}

function ready(name: string, mean: number, groups: { name: string; mean?: number }[] = []) {
  return {
    state: "ready",
    name,
    sectionLabel: "competency",
    responses: 8,
    scores: scores(mean),
    comments: [],
    themes: [],
    groups: groups.map((g) => (g.mean === undefined ? { name: g.name, shown: false } : { name: g.name, shown: true, scores: scores(g.mean, 5) })),
    items: [],
  };
}

describe.skipIf(!hasDb)("impact figures (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  const t0 = new Date("2026-03-15T12:00:00Z");
  const at = (days: number) => new Date(t0.getTime() + days * DAY);

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Impact A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Impact B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function round(org: string, name: string, frozen: unknown, frozenAt: Date | null, extra: Partial<typeof assessment.$inferInsert> = {}) {
    const [row] = await db
      .insert(assessment)
      .values({ orgId: org, name, status: frozenAt ? "closed" : "open", frozenResults: frozen as never, resultsFrozenAt: frozenAt, ...extra })
      .returning({ id: assessment.id });
    return row.id;
  }

  it("reads only frozen, floor-passing snapshots, and joins reruns into one series", async () => {
    const first = await round(orgA, "Pulse", { version: RESULTS_VERSION, results: ready("Pulse", 3.4, [{ name: "Sales", mean: 3.2 }, { name: "Ops" }]) }, at(0));
    const second = await round(orgA, "Pulse", { version: RESULTS_VERSION, results: ready("Pulse", 3.6, [{ name: "Ops", mean: 3.9 }]) }, at(90), { parentAssessmentId: first });
    await round(orgA, "Pulse", { version: RESULTS_VERSION, results: ready("Pulse", 3.9, [{ name: "Sales", mean: 4.1 }]) }, at(180), { parentAssessmentId: second });
    // Not read: last-shown figures of an open survey, a locked round, an old snapshot version.
    await round(orgA, "Open pulse", { version: RESULTS_VERSION, results: ready("Open pulse", 2.0) }, null);
    await round(orgA, "Locked pulse", { version: RESULTS_VERSION, results: { state: "locked", name: "Locked pulse", responses: 3, needed: 2 } }, at(10));
    await round(orgA, "Old pulse", { version: RESULTS_VERSION - 1, results: ready("Old pulse", 2.5) }, at(10));

    const impact = await getImpact(db, orgA);
    const surveys = impact.series.filter((s) => s.kind === "survey");
    expect(surveys.map((s) => s.title)).toEqual(["Pulse"]);
    expect(surveys[0].points.map((p) => p.value)).toEqual([3.4, 3.6, 3.9]);
    expect(surveys[0].parts?.[0]).toMatchObject({ name: "Trust", points: [{ value: 3.5 }, { value: 3.7 }, { value: 4 }] });
    expect(impact.hidden).toBe(0);
    // Only groups a snapshot showed can be chosen; "Ops" was hidden in the first round but shown in the second.
    expect(impact.groups).toEqual(["Ops", "Sales"]);
  });

  it("filters by group using only rounds that showed the group, counting the others as hidden", async () => {
    const impact = await getImpact(db, orgA, { group: "Sales" });
    const pulse = impact.series.find((s) => s.kind === "survey")!;
    expect(pulse.points.map((p) => p.value)).toEqual([3.2, 4.1]);
    expect(impact.hidden).toBe(1);
    // Nothing without survey groups is shown under a group filter.
    expect(impact.series.every((s) => s.kind === "survey" || s.kind === "readiness")).toBe(true);
    expect((await getImpact(db, orgA, { group: "Nobody" })).series).toEqual([]);
  });

  it("leaves out reopened rounds, 360s, and groups a snapshot didn't show", async () => {
    // A reopened round keeps its snapshot but has no frozen time.
    await round(orgB, "Reopened", { version: RESULTS_VERSION, results: ready("Reopened", 3) }, null, { status: "open" });
    await round(orgB, "A 360", { version: RESULTS_VERSION, results: ready("A 360", 3) }, at(1), { kind: "feedback_360" });
    const odd = ready("Odd", 3, [{ name: "Tiny" }]);
    (odd.groups[0] as Record<string, unknown>).scores = scores(1);
    await round(orgB, "Odd", { version: RESULTS_VERSION, results: odd }, at(2));
    const impact = await getImpact(db, orgB);
    expect(impact.series.map((s) => s.title)).toEqual(["Odd"]);
    expect(impact.groups).toEqual([]);
    expect((await getImpact(db, orgB, { group: "Tiny" })).series).toEqual([]);
    await db.delete(assessment).where(eq(assessment.orgId, orgB));
  });

  it("filters by period", async () => {
    const impact = await getImpact(db, orgA, { from: at(60), to: at(120) });
    expect(impact.series.find((s) => s.kind === "survey")?.points.map((p) => p.value)).toEqual([3.6]);
  });

  it("follows a change: its readiness rounds and adoption measures", async () => {
    const [c] = await db.insert(change).values({ orgId: orgA, name: "New rota", startDate: "2026-01-01" }).returning();
    await round(orgA, "Readiness 1", { version: RESULTS_VERSION, results: ready("Readiness 1", 2.9) }, at(5), { changeId: c.id, roundLabel: "September" });
    await round(orgA, "Readiness 2", { version: RESULTS_VERSION, results: ready("Readiness 2", 3.5) }, at(60), { changeId: c.id, roundLabel: "November" });
    const [m] = await db.insert(adoptionMeasure).values({ orgId: orgA, changeId: c.id, name: "Rota app use", unit: "%", target: 80 }).returning();
    await db.insert(adoptionValue).values([
      { measureId: m.id, recordedOn: "2026-04-01", value: 55 },
      { measureId: m.id, recordedOn: "2026-06-01", value: 72 },
    ]);
    const impact = await getImpact(db, orgA, { changeId: c.id });
    expect(impact.series.find((s) => s.kind === "readiness")).toMatchObject({ title: "New rota", points: [{ label: "September", value: 2.9 }, { label: "November", value: 3.5 }] });
    expect(impact.series.find((s) => s.kind === "adoption")).toMatchObject({ title: "Rota app use", target: 80, valueUnit: "%", points: [{ value: 55 }, { value: 72 }] });
    // Surveys outside the change are left out.
    expect(impact.series.some((s) => s.title === "Pulse")).toBe(false);
    expect(impact.changes).toContainEqual({ id: c.id, name: "New rota" });
    // Another organization can't follow it.
    expect(await getImpact(db, orgB, { changeId: c.id })).toMatchObject({ series: [] });
  });

  it("keeps organizations apart", async () => {
    const impact = await getImpact(db, orgB);
    expect(impact.series).toEqual([]);
    expect(impact.groups).toEqual([]);
    expect(impact.changes).toEqual([]);
  });

  it("tracks the top row of closed talent reviews and bench strength as counts", async () => {
    const people = await db
      .insert(person)
      .values(["Ana", "Ben", "Cy", "Di"].map((name) => ({ orgId: orgA, name, email: `${name}-${crypto.randomUUID()}@impact.test`, code: `P-${crypto.randomUUID().slice(0, 8)}` })))
      .returning({ id: person.id });
    const [role1] = await db.insert(keyRole).values({ orgId: orgA, title: "Head of Sales" }).returning();
    await db.insert(keyRole).values({ orgId: orgA, title: "Head of Ops" });
    await db.insert(successor).values({ roleId: role1.id, personId: people[0].id, readiness: "ready_now" });

    const [review] = await db.insert(talentReview).values({ orgId: orgA, name: "Mid-year", reviewOn: "2026-06-30" }).returning();
    await db.insert(talentPlacement).values([
      { reviewId: review.id, personId: people[0].id, performance: "high", potential: "high" },
      { reviewId: review.id, personId: people[1].id, performance: "medium", potential: "medium" },
      { reviewId: review.id, personId: people[2].id, performance: "low", potential: "high" },
      { reviewId: review.id, personId: people[3].id, performance: null, potential: null },
    ]);
    // An open review isn't counted.
    expect((await getImpact(db, orgA)).series.some((s) => s.kind === "review")).toBe(false);
    expect(await closeReview(db, orgA, review.id, at(100))).toBe("ok");

    const impact = await getImpact(db, orgA);
    expect(impact.series.find((s) => s.kind === "review")).toMatchObject({ points: [{ label: "Mid-year", value: 0.67 }] });
    expect(impact.series.find((s) => s.kind === "bench")).toMatchObject({ target: 2, noSuccessor: 1, points: [{ value: 1 }] });
    const [snap] = await db.select().from(benchSnapshot).where(eq(benchSnapshot.orgId, orgA));
    expect(snap).toMatchObject({ roles: 2, readyNow: 1, noSuccessor: 1 });

    // The daily job adds one a month, no more.
    expect(await saveMonthlyBenchSnapshot(db, orgA, at(110))).toBe(false);
    expect(await saveMonthlyBenchSnapshot(db, orgA, at(131))).toBe(true);
    expect(await saveMonthlyBenchSnapshot(db, orgA, at(132))).toBe(false);
    // No key roles, nothing saved.
    expect(await saveBenchSnapshot(db, orgB)).toBe(false);
  });
});
