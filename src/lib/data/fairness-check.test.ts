import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { activity, fairnessField, fairnessValue, keyRole, organization, person, successor, talentPlacement, talentReview, team, user } from "@/db/schema";
import { getFairnessCheck, groupingRows, logFairnessView, OTHER, shownMeasures } from "./fairness-check";

const hasDb = Boolean(process.env.DATABASE_URL);

type M = { highPotential: boolean; highPerformance: boolean; successor: boolean; g: string };
const member = (g: string, hp = false, perf = false, succ = false): M => ({ highPotential: hp, highPerformance: perf, successor: succ, g });
const many = (n: number, g: string, hp = 0) => Array.from({ length: n }, (_, i) => member(g, i < hp));

describe("groupingRows", () => {
  it("compares each group of 5 or more with everyone else, for measures with 5 or more in and out", () => {
    const rows = groupingRows([...many(5, "A", 1), ...many(5, "B", 4)], (m) => m.g);
    const hidden = { highPerformance: null, successors: null };
    expect(rows).toEqual([
      { group: "A", other: false, people: 5, shares: { highPotential: 20, ...hidden }, rest: { highPotential: 80, ...hidden } },
      { group: "B", other: false, people: 5, shares: { highPotential: 80, ...hidden }, rest: { highPotential: 20, ...hidden } },
    ]);
  });

  it("holds back a measure with fewer than 5 people in it or outside it", () => {
    expect([...shownMeasures([...many(5, "A", 4), ...many(5, "B")])]).toEqual([]);
    expect([...shownMeasures([...many(5, "A", 5), ...many(5, "B")])]).toEqual(["highPotential"]);
    expect([...shownMeasures([...many(5, "A", 5), ...many(4, "B", 4), member("B")])]).toEqual([]);
    expect(groupingRows([...many(5, "A", 1), ...many(5, "B", 3)], (m) => m.g)![0].shares.highPotential).toBeNull();
  });

  it("combines small groups into Other and never shows a group under 5", () => {
    const rows = groupingRows([...many(6, "A", 3), ...many(3, "B", 3), ...many(2, "C")], (m) => m.g)!;
    expect(rows.map((r) => [r.group, r.people])).toEqual([["A", 6], [OTHER, 5]]);
    expect(rows[1].shares.highPotential).toBe(60);
    expect(rows[1].rest.highPotential).toBe(50);
  });

  it("folds a group of exactly 4 and shows a group of exactly 5", () => {
    const rows = groupingRows([...many(5, "A", 3), ...many(6, "B", 3), ...many(4, "C"), member("D")], (m) => m.g)!;
    expect(rows.map((r) => [r.group, r.people])).toEqual([["A", 5], ["B", 6], [OTHER, 5]]);
  });

  it("holds a measure back for the whole grouping when any side has none or all of its people in it", () => {
    const rows = groupingRows([...many(5, "A", 5), ...many(5, "B", 1), ...many(5, "C", 2)], (m) => m.g)!;
    expect(rows.every((r) => r.shares.highPotential === null && r.rest.highPotential === null)).toBe(true);
    const fine = groupingRows([...many(5, "A", 4), ...many(5, "B", 1), ...many(5, "C", 2)], (m) => m.g)!;
    expect(fine.map((r) => r.shares.highPotential)).toEqual([80, 20, 40]);
  });

  it("shows nothing when a small group could be worked out from the total", () => {
    expect(groupingRows([...many(6, "A"), ...many(4, "B")], (m) => m.g)).toBeNull();
    expect(groupingRows(many(12, "A"), (m) => m.g)).toBeNull();
  });
});

describe.skipIf(!hasDb)("fairness check (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  let reviewId = "";
  let fieldId = "";
  const userId = crypto.randomUUID();

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Fairness A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Fairness B" }).returning();
    await db.insert(user).values({ id: userId, name: "", email: `${userId}@fairness.test`, organizationId: orgA, organizationRole: "owner" });
    const [ops, sales] = await db.insert(team).values([{ orgId: orgA, name: "Ops" }, { orgId: orgA, name: "Sales" }]).returning();
    [{ id: fieldId }] = await db.insert(fairnessField).values({ orgId: orgA, name: "Age band", choices: ["Under 40", "40 and over"] }).returning();
    // 12 placed people: Ops 7, Sales 5. Levels: Senior 6, Junior 4, none 2.
    const people = await db
      .insert(person)
      .values(
        Array.from({ length: 13 }, (_, i) => ({
          orgId: orgA,
          name: `Person ${i}`,
          email: `p${i}-${crypto.randomUUID()}@fairness.test`,
          code: `F-${crypto.randomUUID().slice(0, 8)}`,
          teamId: i < 7 ? ops.id : sales.id,
          level: i < 6 ? "Senior" : i < 10 ? "Junior" : null,
        })),
      )
      .returning({ id: person.id });
    [{ id: reviewId }] = await db.insert(talentReview).values({ orgId: orgA, name: "Year end", reviewOn: "2026-12-01", status: "closed", closedAt: new Date() }).returning();
    await db.insert(talentPlacement).values(
      people.map((p, i) => ({
        reviewId,
        personId: p.id,
        teamId: i < 7 ? ops.id : sales.id,
        // Person 12 is not placed and must not count.
        performance: i === 12 ? null : i % 2 === 0 ? ("high" as const) : ("medium" as const),
        potential: i === 12 ? null : i < 6 ? ("high" as const) : ("medium" as const),
      })),
    );
    await db.insert(fairnessValue).values(people.slice(0, 11).map((p, i) => ({ fieldId, personId: p.id, value: i < 5 ? "Under 40" : "40 and over" })));
    const [role] = await db.insert(keyRole).values({ orgId: orgA, title: "Head of Ops" }).returning();
    await db.insert(successor).values([{ roleId: role.id, personId: people[0].id, readiness: "ready_now" }, { roleId: role.id, personId: people[1].id, readiness: "one_to_two_years" }]);
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await db.delete(user).where(eq(user.id, userId));
    await client.end();
  });

  it("compares groups of 5 or more, combines the rest and never names anyone", async () => {
    const check = (await getFairnessCheck(db, orgA, reviewId))!;
    expect(check.placed).toBe(12);
    // Only 2 successors: too few to break down, so the measure is held back everywhere.
    expect(check.overall).toEqual({ highPotential: 50, highPerformance: 50, successors: null });
    expect(check.hidden).toEqual(["successors"]);
    const byName = Object.fromEntries(check.groupings.map((g) => [g.name, g]));
    expect(byName.Team.rows!.map((r) => [r.group, r.people])).toEqual([["Ops", 7], ["Sales", 5]]);
    // Nobody in Sales is high potential: 0% would say so of each of them, so high potential is held back for Team.
    expect(byName.Team.rows![0].shares).toEqual({ highPotential: null, highPerformance: 57, successors: null });
    expect(byName.Team.rows![0].rest.highPotential).toBeNull();
    // Junior 4 and Not recorded 2 combine into Other 6.
    expect(byName.Level.rows!.map((r) => [r.group, r.people, r.other])).toEqual([["Senior", 6, false], [OTHER, 6, true]]);
    expect(byName.Location).toMatchObject({ rows: null, reason: "none-recorded" });
    // Under 40: 5, 40 and over: 6, Not recorded: 1. Other would be 1, so the smallest shown joins it.
    expect(byName["Age band"].rows!.map((r) => [r.group, r.people])).toEqual([["40 and over", 6], [OTHER, 6]]);
    for (const g of check.groupings)
      for (const r of g.rows ?? []) {
        expect(r.people).toBeGreaterThanOrEqual(5);
        expect(r.shares.successors).toBeNull();
      }
    expect(JSON.stringify(check)).not.toMatch(/Person \d|F-/);
  });

  it("keeps the figures worked out after closing, so later changes can't be compared", async () => {
    const before = (await getFairnessCheck(db, orgA, reviewId))!;
    // A leader leaves and someone's level changes.
    const [someone] = await db.select({ id: talentPlacement.personId }).from(talentPlacement).where(eq(talentPlacement.reviewId, reviewId)).limit(1);
    await db.update(person).set({ level: "Junior" }).where(eq(person.id, someone.id));
    await db.delete(talentPlacement).where(and(eq(talentPlacement.reviewId, reviewId), eq(talentPlacement.personId, someone.id)));
    expect(await getFairnessCheck(db, orgA, reviewId)).toEqual(before);
  });

  it("shows nothing while a review is open", async () => {
    await db.update(talentReview).set({ status: "open", closedAt: null }).where(eq(talentReview.id, reviewId));
    const open = (await getFairnessCheck(db, orgA, reviewId))!;
    expect(open).toMatchObject({ closed: false, placed: 0, overall: null, groupings: [] });
    await db.update(talentReview).set({ status: "closed", closedAt: new Date() }).where(eq(talentReview.id, reviewId));
  });

  it("shows nothing with too few placed people", async () => {
    const [small] = await db.insert(talentReview).values({ orgId: orgA, name: "Pilot", reviewOn: "2026-06-01", status: "closed", closedAt: new Date() }).returning();
    const check = (await getFairnessCheck(db, orgA, small.id))!;
    expect(check.overall).toBeNull();
    expect(check.groupings.every((g) => g.rows === null)).toBe(true);
  });

  it("is only for the review's own organization", async () => {
    expect(await getFairnessCheck(db, orgB, reviewId)).toBeNull();
  });

  it("logs a view by review name only, once an hour", async () => {
    const actor = { orgId: orgA, userId, email: `${userId}@fairness.test` };
    const now = new Date();
    await logFairnessView(db, actor, "Year end", now);
    await logFairnessView(db, actor, "Year end", new Date(now.getTime() + 60_000));
    const rows = await db
      .select({ subject: activity.subject })
      .from(activity)
      .where(and(eq(activity.organizationId, orgA), eq(activity.action, "fairness_check_viewed")));
    expect(rows).toEqual([{ subject: "Year end" }]);
  });
});
