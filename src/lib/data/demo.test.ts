/** Demo organizations against a real Postgres (skipped without DATABASE_URL). */
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { assessment, organization, user } from "@/db/schema";
import { syncBundledTemplates } from "@/templates/sync";
import { listAssessments } from "./assessments";
import { deleteOldDemos, recentDemoCount, setUpDemoOrg } from "./demo";
import { getSavedPlan } from "./plan";
import { getResults } from "./results";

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
    const [a] = await db.select().from(assessment).where(eq(assessment.orgId, orgId));
    const results = await getResults(db, orgId, a.id);
    expect(results.state).toBe("ready");
    expect(results.state === "ready" && results.responses).toBe(7);
    // The dashboard list counts the same responses.
    expect((await listAssessments(db, orgId)).map((x) => x.responses)).toEqual([7]);
    expect((await getSavedPlan(db, orgId, a.id))?.content.items.length).toBeGreaterThan(0);
    expect(await recentDemoCount(db)).toBe(before + 1);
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
});
