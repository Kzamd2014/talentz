/**
 * The 9-box grid: boxes from agreed placements, movement only against a
 * closed review of the same organization, notes only when asked for, team
 * filter, and the next-step path into a development plan. Database tests
 * skip without DATABASE_URL (always run in CI).
 */
import { readFileSync } from "node:fs";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { devPlan, organization, talentReview, team, user } from "@/db/schema";
import { createOrganizationForUser } from "./organizations";
import { addPerson } from "./people";
import { getGrid, nextStepHint, planForNextStep } from "./talent-grid";
import { closeReview, createReview, savePlacement } from "./talent-reviews";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("talent grid code", () => {
  it("never reads survey or 360 answers", () => {
    expect(readFileSync("src/lib/data/talent-grid.ts", "utf8")).not.toMatch(/\b(answer|response|invite|selfRating|get360Results|getResults)\b/);
  });
});

describe.skipIf(!hasDb)("talent grid (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@grid.test`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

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
    return { orgId, sales: sales.id, ops: ops.id, ana: await add("Ana", sales.id), ben: await add("Ben", sales.id), cy: await add("Cy", ops.id) };
  }

  async function review(orgId: string, name: string, teamIds: string[], fromReviewId: string | null = null) {
    const made = await createReview(db, orgId, { name, reviewOn: "2026-12-01", teamIds, fromReviewId });
    if (!made.ok) throw new Error(made.reason);
    return made.id;
  }

  it("puts people in boxes, filters by team and leaves notes out unless asked", async () => {
    const o = await setUp("boxes");
    const id = await review(o.orgId, "H2", [o.sales, o.ops]);
    await savePlacement(db, o.orgId, id, o.ana, { performance: "high", potential: "high", note: "Private note" });
    await savePlacement(db, o.orgId, id, o.cy, { performance: "low", potential: "medium", note: "" });

    const grid = await getGrid(db, o.orgId, id, { notes: false });
    expect(grid?.boxes.find((b) => b.box.box === 1)?.people.map((p) => p.person)).toEqual(["Ana"]);
    expect(grid?.boxes.find((b) => b.box.box === 6)?.people.map((p) => p.person)).toEqual(["Cy"]);
    expect(grid?.notPlaced.map((p) => p.person)).toEqual(["Ben"]);
    expect(grid?.placed).toBe(2);
    expect(grid?.movement).toBeNull();
    expect(JSON.stringify(grid)).not.toContain("Private note");

    const withNotes = await getGrid(db, o.orgId, id, { notes: true });
    expect(withNotes?.boxes.find((b) => b.box.box === 1)?.people[0].note).toBe("Private note");

    const ops = await getGrid(db, o.orgId, id, { teamId: o.ops, notes: false });
    expect(ops?.team?.name).toBe("Ops");
    expect(ops?.boxes.flatMap((b) => b.people).map((p) => p.person)).toEqual(["Cy"]);
    expect(ops?.notPlaced).toEqual([]);

    const other = await setUp("boxes-other");
    expect(await getGrid(db, other.orgId, id, { notes: true })).toBeNull();
  });

  it("shows codes, not names, in pseudonymous mode", async () => {
    const o = await setUp("codes");
    await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, o.orgId));
    const id = await review(o.orgId, "H2", [o.sales]);
    await savePlacement(db, o.orgId, id, o.ana, { performance: "high", potential: "high", note: "" });
    const text = JSON.stringify(await getGrid(db, o.orgId, id, { notes: true }));
    expect(text).not.toMatch(/"Ana"|"Ben"/);
    expect(text).toMatch(/"P-\d+"/);
  });

  it("measures movement only against a closed review in the same organization", async () => {
    const o = await setUp("movement");
    const first = await review(o.orgId, "H1", [o.sales]);
    await savePlacement(db, o.orgId, first, o.ana, { performance: "medium", potential: "medium", note: "" });
    await savePlacement(db, o.orgId, first, o.ben, { performance: "high", potential: "high", note: "" });
    await closeReview(db, o.orgId, first);

    const second = await review(o.orgId, "H2", [o.sales, o.ops], first);
    await savePlacement(db, o.orgId, second, o.ana, { performance: "high", potential: "medium", note: "" });
    await savePlacement(db, o.orgId, second, o.ben, { performance: "low", potential: "high", note: "" });
    await savePlacement(db, o.orgId, second, o.cy, { performance: "medium", potential: "medium", note: "" });
    const grid = await getGrid(db, o.orgId, second, { notes: false });
    expect(grid?.comparedWith).toEqual({ id: first, name: "H1" });
    const people = grid!.boxes.flatMap((b) => b.people);
    expect(people.find((p) => p.person === "Ana")).toMatchObject({ box: 4, movement: "up", previousBox: 5 });
    expect(people.find((p) => p.person === "Ben")).toMatchObject({ box: 3, movement: "down", previousBox: 1 });
    expect(people.find((p) => p.person === "Cy")).toMatchObject({ box: 5, movement: "new", previousBox: null });
    expect(grid?.movement).toEqual({ up: 1, down: 1, same: 0, mixed: 0, new: 1 });

    // An earlier review that isn't closed (forced here) is never compared with.
    await db.update(talentReview).set({ status: "open" }).where(eq(talentReview.id, first));
    expect((await getGrid(db, o.orgId, second, { notes: false }))?.comparedWith).toBeNull();
    await db.update(talentReview).set({ status: "closed" }).where(eq(talentReview.id, first));

    // Nor is one from another organization.
    const other = await setUp("movement-other");
    const theirs = await review(other.orgId, "Theirs", [other.sales]);
    await closeReview(db, other.orgId, theirs);
    await db.update(talentReview).set({ previousReviewId: theirs }).where(eq(talentReview.id, second));
    const crossed = await getGrid(db, o.orgId, second, { notes: false });
    expect(crossed?.comparedWith).toBeNull();
    expect(crossed?.movement).toBeNull();
  });

  it("opens the person's plan, or starts one, for a placed person's next step", async () => {
    const o = await setUp("steps");
    const id = await review(o.orgId, "H2", [o.sales]);
    await savePlacement(db, o.orgId, id, o.ana, { performance: "low", potential: "high", note: "" });
    expect(await planForNextStep(db, o.orgId, id, o.ben)).toEqual({ ok: false, reason: "not-placed" });
    const started = await planForNextStep(db, o.orgId, id, o.ana);
    expect(started).toMatchObject({ ok: true });
    expect(await nextStepHint(db, o.orgId, id, o.ana)).toMatchObject({ review: "H2", box: { box: 3, name: "Untapped" } });
    expect(await nextStepHint(db, o.orgId, id, o.ben)).toBeNull();
    const again = await planForNextStep(db, o.orgId, id, o.ana);
    expect(again).toEqual(started);
    expect(await db.select().from(devPlan).where(eq(devPlan.personId, o.ana))).toHaveLength(1);
    const other = await setUp("steps-other");
    expect(await planForNextStep(db, other.orgId, id, o.ana)).toEqual({ ok: false, reason: "not-found" });
    expect(await nextStepHint(db, other.orgId, id, o.ana)).toBeNull();
    // Nothing from the review lands on the plan by itself.
    const plan = await db.select().from(devPlan).where(eq(devPlan.personId, o.ana));
    expect(plan[0].title).toBe("Development plan");
  });
});
