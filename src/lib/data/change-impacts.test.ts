/** Who is affected, against a real Postgres (skipped without DATABASE_URL; always runs in CI). */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { assessment, change, changeImpact, invite, organization, response, team } from "@/db/schema";
import { createImpact, deleteImpact, getImpactOnGroup, listImpacts, updateImpact } from "./change-impacts";
import { createChange } from "./changes";
import { createStakeholder } from "./stakeholders";

const hasDb = Boolean(process.env.DATABASE_URL);
const details = { description: null, startDate: "2026-12-01", goLiveDate: null };
const input = { people: null, before: null, after: null };

describe.skipIf(!hasDb)("who is affected (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  let changeId = "";

  beforeAll(async () => {
    [{ id: orgA }, { id: orgB }] = await db.insert(organization).values([{ name: "Affected A" }, { name: "Affected B" }]).returning({ id: organization.id });
    changeId = await createChange(db, orgA, { ...details, name: "New rota" });
  });
  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  it("records groups once each, most affected first", async () => {
    expect(await createImpact(db, orgA, changeId, { ...input, group: "Finance", sizes: { tools: 1 } })).toBe("saved");
    expect(await createImpact(db, orgA, changeId, { ...input, group: "Warehouse", people: 40, sizes: { tasks: 3, pay: 1 } })).toBe("saved");
    expect(await createImpact(db, orgA, changeId, { ...input, group: "warehouse", sizes: { tasks: 1 } })).toBe("taken");
    const view = await listImpacts(db, orgA, changeId);
    expect(view?.impacts.map((i) => i.group)).toEqual(["Warehouse", "Finance"]);

    const [warehouse, finance] = view!.impacts;
    expect(await updateImpact(db, orgA, changeId, finance.id, { ...input, group: "WAREHOUSE", sizes: { tools: 1 } })).toBe("taken");
    // Saving a group under its own name is fine.
    expect(await updateImpact(db, orgA, changeId, warehouse.id, { ...input, group: "warehouse", sizes: { tasks: 2 } })).toBe("saved");
    expect(await getImpactOnGroup(db, orgA, changeId, warehouse.id)).toMatchObject({ group: "warehouse", people: null, sizes: { tasks: 2 } });
  });

  it("adding the same group twice at once keeps one", async () => {
    const results = await Promise.all([1, 2].map(() => createImpact(db, orgA, changeId, { ...input, group: "Drivers", sizes: { place: 2 } })));
    expect(results.sort()).toEqual(["saved", "taken"]);
  });

  it("lists known groups with nothing recorded, but never access code groups, 360 raters or groups seen only in answers", async () => {
    await db.insert(team).values({ orgId: orgA, name: "Field Sales", groupTags: ["Sales"] });
    await createStakeholder(db, orgA, changeId, { name: "Quillon Zebedee", group: "Warehouse", notes: null, influence: 3, support: 3, action: null, actionOwner: null });
    const [survey, feedback] = await db
      .insert(assessment)
      .values([
        { orgId: orgA, name: "Pulse", changeId },
        { orgId: orgA, name: "360", kind: "feedback_360", changeId },
      ])
      .returning({ id: assessment.id });
    await db.insert(invite).values([
      { assessmentId: survey.id, email: "a@affected.test", groupTag: "Sales", tokenHash: randomUUID() },
      { assessmentId: survey.id, kind: "code", email: "", groupTag: "Night shift", used: true, tokenHash: randomUUID() },
      { assessmentId: feedback.id, email: "b@affected.test", groupTag: "Direct reports", tokenHash: randomUUID() },
    ]);
    await db.insert(response).values({ assessmentId: survey.id, groupTag: "Only in answers", submittedOn: "2027-01-05" });
    expect((await listImpacts(db, orgA, changeId))?.missing).toEqual(["Field Sales"]);
    // Recorded under the tag counts for the team.
    await createImpact(db, orgA, changeId, { ...input, group: "sales", sizes: { goals: 1 } });
    expect((await listImpacts(db, orgA, changeId))?.missing).toEqual([]);
  });

  it("keeps organizations apart, and goes with its change", async () => {
    const { impacts } = (await listImpacts(db, orgA, changeId))!;
    expect(await listImpacts(db, orgB, changeId)).toBeNull();
    expect(await getImpactOnGroup(db, orgB, changeId, impacts[0].id)).toBeNull();
    expect(await createImpact(db, orgB, changeId, { ...input, group: "Theirs", sizes: { tasks: 1 } })).toBe("missing");
    expect(await updateImpact(db, orgB, changeId, impacts[0].id, { ...input, group: "Theirs", sizes: { tasks: 1 } })).toBe("missing");
    expect(await deleteImpact(db, orgB, changeId, impacts[0].id)).toBe(false);
    expect(await deleteImpact(db, orgA, changeId, impacts[0].id)).toBe(true);
    await db.delete(change).where(eq(change.id, changeId));
    expect(await db.select().from(changeImpact).where(eq(changeImpact.orgId, orgA))).toEqual([]);
  });
});
