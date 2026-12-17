/**
 * Talent reviews: open, fill, close and copy forward; managers see and propose
 * only for people on their own teams in the review; placements in the
 * download, deleted with the person and by retention; codes in pseudonymous
 * mode. Database tests skip without DATABASE_URL (always run in CI).
 */
import { readFileSync } from "node:fs";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { managerTeam, organization, person, talentPlacement, team, user } from "@/db/schema";
import { createOrganizationForUser } from "./organizations";
import { addPerson, exportPerson, removePerson } from "./people";
import { cleanUpOrganization } from "./retention";
import {
  acceptProposal,
  addJoiners,
  closeReview,
  createReview,
  getManagerReview,
  getReview,
  listClosedReviews,
  listManagerReviews,
  listReviews,
  proposePlacement,
  readLevel,
  savePlacement,
} from "./talent-reviews";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("talent reviews code", () => {
  it("never reads survey or 360 answers", () => {
    const src = readFileSync("src/lib/data/talent-reviews.ts", "utf8");
    expect(src).not.toMatch(/\b(answer|response|invite|selfRating|get360Results|getResults)\b/);
  });
  it("reads levels strictly", () => {
    expect(readLevel("high")).toBe("high");
    expect(readLevel("High")).toBeNull();
    expect(readLevel("")).toBeNull();
  });
});

describe.skipIf(!hasDb)("talent reviews (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@reviews.test`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  /** An organization with Sales (Ana, Ben) and Ops (Cy), and a manager of each. */
  async function setUp(tag: string) {
    const owner = crypto.randomUUID();
    await db.insert(user).values({ id: owner, name: "", email: mail(tag) });
    userIds.push(owner);
    const orgId = await createOrganizationForUser(db, owner, `Org ${tag}`);
    orgIds.push(orgId);
    const [sales] = await db.insert(team).values({ orgId, name: "Sales" }).returning();
    const [ops] = await db.insert(team).values({ orgId, name: "Ops" }).returning();
    const add = async (name: string, teamId: string | null) => {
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
    return { orgId, sales: sales.id, ops: ops.id, ana, ben, cy, salesManager: await manager("Sam", sales.id), opsManager: await manager("Oli", ops.id) };
  }

  it("opens for the people on the chosen teams, fills, closes and copies forward", async () => {
    const o = await setUp("cycle");
    expect(await createReview(db, o.orgId, { name: " ", reviewOn: "2026-12-01", teamIds: [o.sales], fromReviewId: null })).toEqual({ ok: false, reason: "name" });
    expect(await createReview(db, o.orgId, { name: "H2", reviewOn: "12/01/2026", teamIds: [o.sales], fromReviewId: null })).toEqual({ ok: false, reason: "date" });
    expect(await createReview(db, o.orgId, { name: "H2", reviewOn: "2026-12-01", teamIds: [], fromReviewId: null })).toEqual({ ok: false, reason: "teams" });
    const made = await createReview(db, o.orgId, { name: "H2 2026", reviewOn: "2026-12-01", teamIds: [o.sales], fromReviewId: null });
    if (!made.ok) throw new Error();
    let review = await getReview(db, o.orgId, made.id);
    expect(review?.placements.map((p) => p.person).sort()).toEqual(["Ana", "Ben"]);
    expect(review?.teams).toEqual([{ id: o.sales, name: "Sales" }]);

    expect(await savePlacement(db, o.orgId, made.id, o.ana, { performance: "high", potential: "medium", note: "  Led the launch  " })).toBe("ok");
    // Someone not in the review can't be placed.
    expect(await savePlacement(db, o.orgId, made.id, o.cy, { performance: "high", potential: "high", note: "" })).toBe("not-found");
    review = await getReview(db, o.orgId, made.id);
    expect(review?.placements.find((p) => p.personId === o.ana)).toMatchObject({ performance: "high", potential: "medium", note: "Led the launch" });

    // A new joiner is brought in, once.
    const dee = await addPerson(db, o.orgId, { name: "Dee", email: mail("dee-cycle"), jobTitle: null, teamId: o.sales });
    if (!dee.ok) throw new Error();
    expect(await addJoiners(db, o.orgId, made.id)).toEqual({ state: "ok", added: 1 });
    expect(await addJoiners(db, o.orgId, made.id)).toEqual({ state: "ok", added: 0 });

    expect(await closeReview(db, o.orgId, made.id)).toBe("ok");
    expect(await savePlacement(db, o.orgId, made.id, o.ben, { performance: "low", potential: "low", note: "" })).toBe("closed");
    expect(await closeReview(db, o.orgId, made.id)).toBe("closed");
    expect(await listClosedReviews(db, o.orgId)).toEqual([{ id: made.id, name: "H2 2026", reviewOn: "2026-12-01" }]);

    // The next review starts from the agreed placements, without notes.
    const next = await createReview(db, o.orgId, { name: "H1 2027", reviewOn: "2027-06-01", teamIds: [o.sales, o.ops], fromReviewId: made.id });
    if (!next.ok) throw new Error();
    const copied = await getReview(db, o.orgId, next.id);
    expect(copied?.previous).toEqual({ id: made.id, name: "H2 2026" });
    expect(copied?.placements.find((p) => p.personId === o.ana)).toMatchObject({
      performance: "high",
      potential: "medium",
      note: "",
      previous: { performance: "high", potential: "medium" },
    });
    expect(copied?.placements.find((p) => p.personId === o.cy)).toMatchObject({ performance: null, previous: null });
    expect((await listReviews(db, o.orgId)).map((r) => [r.name, r.status, r.people])).toEqual([
      ["H1 2027", "open", 4],
      ["H2 2026", "closed", 3],
    ]);
    // Only a closed review of this organization can be the starting point.
    expect(await createReview(db, o.orgId, { name: "X", reviewOn: "2027-06-01", teamIds: [o.sales], fromReviewId: next.id })).toEqual({ ok: false, reason: "from" });
  });

  it("lets managers see and propose only for their own people, and practitioners accept", async () => {
    const o = await setUp("managers");
    const made = await createReview(db, o.orgId, { name: "Review", reviewOn: "2026-12-01", teamIds: [o.sales, o.ops], fromReviewId: null });
    if (!made.ok) throw new Error();
    await savePlacement(db, o.orgId, made.id, o.cy, { performance: "medium", potential: "high", note: "Ops note: private to Ops" });

    const sales = await getManagerReview(db, o.orgId, o.salesManager, made.id);
    expect(sales?.placements.map((p) => p.person).sort()).toEqual(["Ana", "Ben"]);
    expect(JSON.stringify(sales)).not.toContain("Ops note");
    expect(await listManagerReviews(db, o.orgId, o.salesManager)).toMatchObject([{ id: made.id, people: 2 }]);

    expect(await proposePlacement(db, o.orgId, o.salesManager, made.id, o.cy, { performance: "low", potential: "low", note: "" })).toBe("not-found");
    expect(await proposePlacement(db, o.orgId, o.salesManager, made.id, o.ana, { performance: "high", potential: "high", note: "Ready for more" })).toBe("ok");
    const proposed = (await getReview(db, o.orgId, made.id))?.placements.find((p) => p.personId === o.ana);
    expect(proposed).toMatchObject({ performance: null, proposal: { performance: "high", potential: "high", note: "Ready for more" } });
    expect(await acceptProposal(db, o.orgId, made.id, o.ana)).toBe("ok");
    expect((await getReview(db, o.orgId, made.id))?.placements.find((p) => p.personId === o.ana)).toMatchObject({
      performance: "high",
      potential: "high",
      note: "Ready for more",
    });
    // No proposal to accept.
    expect(await acceptProposal(db, o.orgId, made.id, o.ben)).toBe("not-found");

    // Moving team: the manager no longer sees or proposes for them.
    await db.update(person).set({ teamId: o.ops }).where(eq(person.id, o.ben));
    expect((await getManagerReview(db, o.orgId, o.salesManager, made.id))?.placements.map((p) => p.person)).toEqual(["Ana"]);
    expect(await proposePlacement(db, o.orgId, o.salesManager, made.id, o.ben, { performance: "low", potential: "low", note: "" })).toBe("not-found");

    // A review that doesn't cover their team shows nothing; another organization nothing.
    const opsOnly = await createReview(db, o.orgId, { name: "Ops only", reviewOn: "2026-12-02", teamIds: [o.ops], fromReviewId: null });
    if (!opsOnly.ok) throw new Error();
    await db.update(person).set({ teamId: o.sales }).where(eq(person.id, o.ben));
    expect(await getManagerReview(db, o.orgId, o.salesManager, opsOnly.id)).toBeNull();
    const other = await setUp("managers-other");
    expect(await getManagerReview(db, other.orgId, o.salesManager, made.id)).toBeNull();
    expect(await getReview(db, other.orgId, made.id)).toBeNull();
    expect(await savePlacement(db, other.orgId, made.id, o.ana, { performance: "low", potential: "low", note: "" })).toBe("not-found");

    // Closed: no more proposals.
    await closeReview(db, o.orgId, made.id);
    expect(await proposePlacement(db, o.orgId, o.salesManager, made.id, o.ana, { performance: "low", potential: "low", note: "" })).toBe("closed");
  });

  it("never shows a manager what was written while the person was on another manager's team, or another manager's proposal", async () => {
    const o = await setUp("moves");
    const made = await createReview(db, o.orgId, { name: "Review", reviewOn: "2026-12-01", teamIds: [o.sales, o.ops], fromReviewId: null });
    if (!made.ok) throw new Error();
    await proposePlacement(db, o.orgId, o.salesManager, made.id, o.ben, { performance: "low", potential: "medium", note: "Struggling since the reorg" });
    await savePlacement(db, o.orgId, made.id, o.ben, { performance: "low", potential: "medium", note: "Agreed in Sales" });
    // Ben moves to Ops: the Ops manager sees him, but not the Sales manager's words or the old note.
    await db.update(person).set({ teamId: o.ops }).where(eq(person.id, o.ben));
    const ops = await getManagerReview(db, o.orgId, o.opsManager, made.id);
    const ben = ops?.placements.find((p) => p.personId === o.ben);
    expect(ben).toMatchObject({ performance: "low", note: "", proposal: null, team: null });
    expect(JSON.stringify(ops)).not.toMatch(/reorg|Agreed in Sales/);

    // A co-manager of Sales sees only their own proposal.
    const co = crypto.randomUUID();
    await db.insert(user).values({ id: co, name: "Co", email: mail("co-moves"), organizationId: o.orgId, organizationRole: "manager" });
    userIds.push(co);
    await db.insert(managerTeam).values({ userId: co, teamId: o.sales });
    await proposePlacement(db, o.orgId, o.salesManager, made.id, o.ana, { performance: "high", potential: "high", note: "Sam's view" });
    const coView = await getManagerReview(db, o.orgId, co, made.id);
    expect(coView?.placements.find((p) => p.personId === o.ana)?.proposal).toBeNull();
    expect(JSON.stringify(coView)).not.toContain("Sam's view");

    // Earlier placements never reach managers.
    await closeReview(db, o.orgId, made.id);
    const next = await createReview(db, o.orgId, { name: "Next", reviewOn: "2027-06-01", teamIds: [o.sales, o.ops], fromReviewId: made.id });
    if (!next.ok) throw new Error();
    const sales = await getManagerReview(db, o.orgId, o.salesManager, next.id);
    expect(sales?.placements.every((p) => p.previous === null)).toBe(true);
  });

  it("puts placements in the download, deletes them with the person, and after the retention period", async () => {
    const o = await setUp("data");
    const made = await createReview(db, o.orgId, { name: "Review", reviewOn: "2026-12-01", teamIds: [o.sales], fromReviewId: null });
    if (!made.ok) throw new Error();
    await savePlacement(db, o.orgId, made.id, o.ana, { performance: "medium", potential: "high", note: "Growing fast" });
    await proposePlacement(db, o.orgId, o.salesManager, made.id, o.ana, { performance: "high", potential: "high", note: "" });
    expect((await exportPerson(db, o.orgId, o.ana))?.talentReviews).toEqual([
      {
        review: "Review",
        date: "2026-12-01",
        status: "open",
        performance: "medium",
        potential: "high",
        note: "Growing fast",
        managerProposal: { performance: "high", potential: "high", note: "" },
      },
    ]);

    expect(await removePerson(db, o.orgId, o.ben)).toBe("Ben");
    expect(await db.select().from(talentPlacement).where(eq(talentPlacement.personId, o.ben))).toEqual([]);

    const closed = new Date("2026-12-02T00:00:00Z");
    await closeReview(db, o.orgId, made.id, closed);
    // Default 24 months: kept at 23, deleted at 25.
    expect((await cleanUpOrganization(db, o.orgId, new Date("2028-11-01T00:00:00Z"))).reviews).toBe(0);
    expect((await cleanUpOrganization(db, o.orgId, new Date("2029-01-03T00:00:00Z"))).reviews).toBe(1);
    expect(await getReview(db, o.orgId, made.id)).toBeNull();
    expect(await db.select().from(talentPlacement).where(eq(talentPlacement.personId, o.ana))).toEqual([]);
  });

  it("shows codes everywhere in pseudonymous mode", async () => {
    const o = await setUp("codes");
    await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, o.orgId));
    const made = await createReview(db, o.orgId, { name: "Review", reviewOn: "2026-12-01", teamIds: [o.sales], fromReviewId: null });
    if (!made.ok) throw new Error();
    const forPractitioner = JSON.stringify(await getReview(db, o.orgId, made.id));
    const forManager = JSON.stringify(await getManagerReview(db, o.orgId, o.salesManager, made.id));
    for (const text of [forPractitioner, forManager]) {
      expect(text).not.toMatch(/"Ana"|"Ben"/);
      expect(text).toMatch(/"P-\d+"/);
    }
  });
});
