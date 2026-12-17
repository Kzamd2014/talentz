/**
 * Talent data settings: managers can propose only while the setting is on;
 * a person sees their own agreed placement from the latest closed review on
 * their plan page only while sharing is on (off by default), and never open
 * reviews, proposals, notes or succession. Database tests skip without DATABASE_URL.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { managerTeam, organization, team, user } from "@/db/schema";
import { createPlan, issuePlanLink } from "./dev-plans";
import { createOrganizationForUser } from "./organizations";
import { addPerson } from "./people";
import { acceptPlanNotice, getPersonPlan } from "./plan-page";
import { addSuccessor, createRole } from "./succession";
import { getTalentSettings, placementForPerson, saveTalentSettings } from "./talent-settings";
import { closeReview, createReview, getManagerReview, proposePlacement, savePlacement } from "./talent-reviews";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("talent settings (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@talent-settings.test`;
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
    const p = await addPerson(db, orgId, { name: "Ana", email: mail(`ana-${tag}`), jobTitle: null, teamId: sales.id });
    if (!p.ok) throw new Error();
    const managerId = crypto.randomUUID();
    await db.insert(user).values({ id: managerId, name: "Sam", email: mail(`sam-${tag}`), organizationId: orgId, organizationRole: "manager" });
    userIds.push(managerId);
    await db.insert(managerTeam).values({ userId: managerId, teamId: sales.id });
    return { orgId, sales: sales.id, ana: p.id, managerId };
  }

  it("defaults to managers proposing and nothing shared with the person", async () => {
    const o = await setUp("defaults");
    expect(await getTalentSettings(db, o.orgId)).toEqual({ managersCanPropose: true, sharePlacementWithPerson: false });
  });

  it("refuses manager proposals while the setting is off", async () => {
    const o = await setUp("propose");
    const made = await createReview(db, o.orgId, { name: "H2", reviewOn: "2026-12-01", teamIds: [o.sales], fromReviewId: null });
    if (!made.ok) throw new Error();
    await saveTalentSettings(db, o.orgId, { managersCanPropose: false, sharePlacementWithPerson: false });
    expect(await proposePlacement(db, o.orgId, o.managerId, made.id, o.ana, { performance: "high", potential: "high", note: "" })).toBe("off");
    expect((await getManagerReview(db, o.orgId, o.managerId, made.id))?.canPropose).toBe(false);
    await saveTalentSettings(db, o.orgId, { managersCanPropose: true, sharePlacementWithPerson: false });
    expect(await proposePlacement(db, o.orgId, o.managerId, made.id, o.ana, { performance: "high", potential: "high", note: "" })).toBe("ok");
  });

  it("shows the person their latest closed placement only while sharing is on, and never succession", async () => {
    const o = await setUp("share");
    const first = await createReview(db, o.orgId, { name: "Mid-year", reviewOn: "2026-06-01", teamIds: [o.sales], fromReviewId: null });
    if (!first.ok) throw new Error();
    await savePlacement(db, o.orgId, first.id, o.ana, { performance: "medium", potential: "medium", note: "Secret placement note" });
    await closeReview(db, o.orgId, first.id);
    const second = await createReview(db, o.orgId, { name: "Year-end", reviewOn: "2026-12-01", teamIds: [o.sales], fromReviewId: first.id });
    if (!second.ok) throw new Error();
    await savePlacement(db, o.orgId, second.id, o.ana, { performance: "high", potential: "high", note: "" });
    await proposePlacement(db, o.orgId, o.managerId, second.id, o.ana, { performance: "low", potential: "low", note: "Secret proposal" });
    const role = await createRole(db, o.orgId, { title: "Secret CFO role", teamId: null, holderPersonId: null });
    if (!role.ok) throw new Error();
    await addSuccessor(db, o.orgId, role.id, o.ana, { readiness: "ready_now", note: "Secret successor note" });

    const planId = await createPlan(db, o.orgId, o.ana, { title: "Plan", reviewOn: null });
    const link = await issuePlanLink(db, o.orgId, planId!);
    if (!link.ok) throw new Error();
    await acceptPlanNotice(db, link.token);

    // Off by default: nothing about placements or succession.
    let page = await getPersonPlan(db, link.token);
    expect(page?.talent).toBeNull();
    expect(JSON.stringify(page)).not.toMatch(/Mid-year|Year-end|Secret|Steady core|Ready for more/);

    // On: the latest closed review's agreed placement only (the open review doesn't count).
    await saveTalentSettings(db, o.orgId, { managersCanPropose: true, sharePlacementWithPerson: true });
    page = await getPersonPlan(db, link.token);
    expect(page?.talent).toMatchObject({ review: "Mid-year", date: "2026-06-01", box: { box: 5, name: "Steady core" } });
    expect(JSON.stringify(page)).not.toMatch(/Secret|Year-end/);

    await closeReview(db, o.orgId, second.id);
    expect((await placementForPerson(db, o.orgId, o.ana))?.box.name).toBe("Ready for more");
    const closedPage = JSON.stringify(await getPersonPlan(db, link.token));
    expect(closedPage).not.toMatch(/Secret|Plan a stretch/);

    // Left unplaced in the latest closed review: nothing older shows.
    const third = await createReview(db, o.orgId, { name: "Next year", reviewOn: "2027-06-01", teamIds: [o.sales], fromReviewId: null });
    if (!third.ok) throw new Error();
    await closeReview(db, o.orgId, third.id);
    expect(await placementForPerson(db, o.orgId, o.ana)).toBeNull();

    // Another organization's setting or review never applies.
    const other = await setUp("share-other");
    await saveTalentSettings(db, other.orgId, { managersCanPropose: true, sharePlacementWithPerson: true });
    expect(await placementForPerson(db, other.orgId, o.ana)).toBeNull();

    await saveTalentSettings(db, o.orgId, { managersCanPropose: true, sharePlacementWithPerson: false });
    expect((await getPersonPlan(db, link.token))?.talent).toBeNull();
    await db.update(organization).set({ sharePlacementWithPerson: false }).where(eq(organization.id, other.orgId));
  });
});
