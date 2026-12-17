/**
 * Calibration meetings: every move needs a reason and is logged; the log is
 * scoped to the organization; managers see only their own people unless the
 * shared view is on, and other teams' notes and proposals never reach them;
 * the spread check is information only. Database tests skip without
 * DATABASE_URL (always run in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { managerTeam, organization, person, talentReview, team, user } from "@/db/schema";
import { getSpreadGuide, listMoves, moveInCalibration, readGuide, saveSpreadGuide, setSharedView, spreadOf } from "./calibration";
import { createOrganizationForUser } from "./organizations";
import { addPerson, exportPerson } from "./people";
import { closeReview, createReview, getManagerReview, getReview, proposePlacement, savePlacement } from "./talent-reviews";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("spread check", () => {
  it("reads a guide of three whole percentages adding to 100", () => {
    expect(readGuide({ low: "20", medium: "60", high: "20" })).toEqual({ low: 20, medium: 60, high: 20 });
    expect(readGuide({ low: "20", medium: "60", high: "30" })).toBeNull();
    expect(readGuide({ low: "20.5", medium: "59.5", high: "20" })).toBeNull();
    expect(readGuide({ low: "-10", medium: "90", high: "20" })).toBeNull();
    expect(readGuide({ low: "", medium: "100", high: "0" })).toBeNull();
  });

  it("counts only placed people and shows the guide beside them", () => {
    const spread = spreadOf(
      [
        { performance: "high", potential: "medium" },
        { performance: "high", potential: "low" },
        { performance: "low", potential: "low" },
        { performance: null, potential: "high" },
      ],
      { low: 20, medium: 60, high: 20 },
    );
    expect(spread.placed).toBe(3);
    expect(spread.performance).toEqual([
      { level: "low", count: 1, percent: 33, guide: 20 },
      { level: "medium", count: 0, percent: 0, guide: 60 },
      { level: "high", count: 2, percent: 67, guide: 20 },
    ]);
    expect(spreadOf([], null).performance.every((r) => r.percent === 0 && r.guide === null)).toBe(true);
  });
});

describe.skipIf(!hasDb)("calibration (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@calibration.test`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  /** Sales (Ana, Ben) and Ops (Cy), a manager of each, and an open review of both teams. */
  async function setUp(tag: string) {
    const owner = crypto.randomUUID();
    await db.insert(user).values({ id: owner, name: "", email: mail(tag) });
    userIds.push(owner);
    const orgId = await createOrganizationForUser(db, owner, `Org ${tag}`);
    orgIds.push(orgId);
    const [sales] = await db.insert(team).values({ orgId, name: "Sales" }).returning();
    const [ops] = await db.insert(team).values({ orgId, name: "Ops" }).returning();
    const add = async (name: string, teamId: string) => {
      const p = await addPerson(db, orgId, { name, email: mail(`${name}-${tag}`), jobTitle: null, teamId });
      if (!p.ok) throw new Error(p.reason);
      return p.id;
    };
    const ana = await add("Ana", sales.id);
    const ben = await add("Ben", sales.id);
    const cy = await add("Cy", ops.id);
    const manager = async (name: string, teamId: string) => {
      const id = crypto.randomUUID();
      await db.insert(user).values({ id, name, email: mail(`${name}-${tag}`), organizationId: orgId, organizationRole: "manager" });
      userIds.push(id);
      await db.insert(managerTeam).values({ userId: id, teamId });
      return id;
    };
    const made = await createReview(db, orgId, { name: "H2", reviewOn: "2026-12-01", teamIds: [sales.id, ops.id], fromReviewId: null });
    if (!made.ok) throw new Error();
    const actor = { userId: owner, email: mail(tag) };
    return { orgId, actor, reviewId: made.id, sales: sales.id, ops: ops.id, ana, ben, cy, salesManager: await manager("Sam", sales.id), opsManager: await manager("Oli", ops.id) };
  }

  it("needs a reason for every move and logs who moved whom, from where to where and why", async () => {
    const o = await setUp("moves");
    await savePlacement(db, o.orgId, o.reviewId, o.ana, { performance: "medium", potential: "medium", note: "" });
    expect(await moveInCalibration(db, o.orgId, o.actor, o.reviewId, o.ana, { performance: "high", potential: "medium", reason: "   " })).toBe("reason");
    expect(
      await moveInCalibration(db, o.orgId, o.actor, o.reviewId, o.ana, { performance: "high", potential: "medium", reason: "x".repeat(201) }),
    ).toBe("reason");
    expect(await moveInCalibration(db, o.orgId, o.actor, o.reviewId, o.ana, { performance: "medium", potential: "medium", reason: "Same" })).toBe(
      "unchanged",
    );
    expect(await listMoves(db, o.orgId, o.reviewId)).toEqual([]);

    expect(
      await moveInCalibration(db, o.orgId, o.actor, o.reviewId, o.ana, { performance: "high", potential: "medium", reason: "  Led the launch  " }),
    ).toBe("ok");
    expect(await moveInCalibration(db, o.orgId, o.actor, o.reviewId, o.ben, { performance: "low", potential: "high", reason: "New in role" })).toBe("ok");
    expect((await getReview(db, o.orgId, o.reviewId))?.placements.find((p) => p.personId === o.ana)).toMatchObject({
      performance: "high",
      potential: "medium",
    });
    const log = await listMoves(db, o.orgId, o.reviewId);
    expect(log.map((m) => [m.person, m.fromPerformance, m.fromPotential, m.toPerformance, m.toPotential, m.reason, m.by])).toEqual([
      ["Ben", null, null, "low", "high", "New in role", o.actor.email],
      ["Ana", "medium", "medium", "high", "medium", "Led the launch", o.actor.email],
    ]);

    // The person's download has the moves and reasons, but not who moved them.
    const download = (await exportPerson(db, o.orgId, o.ana))?.calibrationMoves;
    expect(download).toMatchObject([{ review: "H2", from: { performance: "medium" }, to: { performance: "high" }, reason: "Led the launch" }]);
    expect(download?.[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(JSON.stringify(download)).not.toContain(o.actor.email);

    // Someone outside the review, another organization, or a closed review: no move.
    const other = await setUp("moves-other");
    expect(await moveInCalibration(db, other.orgId, other.actor, o.reviewId, o.ana, { performance: "low", potential: "low", reason: "x" })).toBe(
      "not-found",
    );
    expect(await moveInCalibration(db, o.orgId, o.actor, o.reviewId, other.ana, { performance: "low", potential: "low", reason: "x" })).toBe(
      "not-found",
    );
    expect(await listMoves(db, other.orgId, o.reviewId)).toEqual([]);
    // The spread check never stops closing.
    await saveSpreadGuide(db, o.orgId, { low: 10, medium: 80, high: 10 });
    expect(await closeReview(db, o.orgId, o.reviewId)).toBe("ok");
    expect(await moveInCalibration(db, o.orgId, o.actor, o.reviewId, o.ana, { performance: "low", potential: "low", reason: "x" })).toBe("closed");
    expect(await setSharedView(db, o.orgId, o.reviewId, true)).toBe("closed");
  });

  it("shows managers only their own people unless the shared view is on, and never other teams' notes or proposals", async () => {
    const o = await setUp("shared");
    await savePlacement(db, o.orgId, o.reviewId, o.cy, { performance: "medium", potential: "high", note: "Ops note: private to Ops" });
    await proposePlacement(db, o.orgId, o.opsManager, o.reviewId, o.cy, { performance: "high", potential: "high", note: "Oli's proposal note" });

    const own = await getManagerReview(db, o.orgId, o.salesManager, o.reviewId);
    expect(own?.shared).toBe(false);
    expect(own?.placements.map((p) => [p.person, p.own])).toEqual([
      ["Ana", true],
      ["Ben", true],
    ]);

    expect(await setSharedView(db, o.orgId, o.reviewId, true)).toBe("ok");
    const shared = await getManagerReview(db, o.orgId, o.salesManager, o.reviewId);
    expect(shared?.shared).toBe(true);
    expect(shared?.placements.map((p) => [p.person, p.own]).sort()).toEqual([
      ["Ana", true],
      ["Ben", true],
      ["Cy", false],
    ]);
    expect(shared?.placements.find((p) => p.personId === o.cy)).toMatchObject({ performance: "medium", potential: "high", note: "", proposal: null });
    expect(JSON.stringify(shared)).not.toContain("private to Ops");
    expect(JSON.stringify(shared)).not.toContain("Oli's proposal");
    // Still can't propose for someone else's people.
    expect(await proposePlacement(db, o.orgId, o.salesManager, o.reviewId, o.cy, { performance: "low", potential: "low", note: "" })).toBe("not-found");
    // Another organization can't switch it.
    const other = await setUp("shared-other");
    expect(await setSharedView(db, other.orgId, o.reviewId, false)).toBe("not-found");

    // Someone placed in Ops who has since left: shown with no team, after the teams, so the order hides where they were placed.
    const [legal] = await db.insert(team).values({ orgId: o.orgId, name: "Legal" }).returning();
    await db.update(person).set({ teamId: legal.id }).where(eq(person.id, o.cy));
    const moved = await getManagerReview(db, o.orgId, o.salesManager, o.reviewId);
    expect(moved?.placements.map((p) => [p.person, p.team])).toEqual([
      ["Ana", "Sales"],
      ["Ben", "Sales"],
      ["Cy", null],
    ]);

    // Once closed, the shared view ends and the flag is cleared.
    await closeReview(db, o.orgId, o.reviewId);
    const [flag] = await db.select({ on: talentReview.sharedView }).from(talentReview).where(eq(talentReview.id, o.reviewId));
    expect(flag.on).toBe(false);
    const closed = await getManagerReview(db, o.orgId, o.salesManager, o.reviewId);
    expect(closed?.shared).toBe(false);
    expect(closed?.placements.map((p) => p.person)).toEqual(["Ana", "Ben"]);
  });

  it("shows codes, not names, in the log and the shared view in pseudonymous mode", async () => {
    const o = await setUp("codes");
    await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, o.orgId));
    await moveInCalibration(db, o.orgId, o.actor, o.reviewId, o.cy, { performance: "high", potential: "high", reason: "Strong year" });
    await setSharedView(db, o.orgId, o.reviewId, true);
    const log = JSON.stringify(await listMoves(db, o.orgId, o.reviewId));
    const shared = JSON.stringify(await getManagerReview(db, o.orgId, o.salesManager, o.reviewId));
    for (const text of [log, shared]) {
      expect(text).not.toMatch(/"Ana"|"Ben"|"Cy"/);
      expect(text).toMatch(/"P-\d+"/);
    }
  });

  it("keeps one spread guide per organization, and can clear it", async () => {
    const o = await setUp("guide");
    expect(await getSpreadGuide(db, o.orgId)).toBeNull();
    await saveSpreadGuide(db, o.orgId, { low: 25, medium: 50, high: 25 });
    expect(await getSpreadGuide(db, o.orgId)).toEqual({ low: 25, medium: 50, high: 25 });
    await saveSpreadGuide(db, o.orgId, null);
    expect(await getSpreadGuide(db, o.orgId)).toBeNull();
  });
});
