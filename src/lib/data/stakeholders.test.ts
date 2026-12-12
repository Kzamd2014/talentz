/**
 * Stakeholder maps against a real Postgres (skipped without DATABASE_URL;
 * always runs in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { organization, stakeholder, stakeholderMove } from "@/db/schema";
import type { StakeholderInput } from "@/lib/stakeholders/validate";
import { createChange, deleteChange } from "./changes";
import { createStakeholder, deleteStakeholder, getStakeholder, listStakeholders, updateStakeholder } from "./stakeholders";

const hasDb = Boolean(process.env.DATABASE_URL);

const person = (over: Partial<StakeholderInput> = {}): StakeholderInput => ({
  name: "Head of Sales",
  group: "Sales",
  notes: "Worried about quarter-end.",
  influence: 5,
  support: 2,
  action: "Meet one to one before launch",
  actionOwner: "Kim",
  ...over,
});

describe.skipIf(!hasDb)("stakeholders (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Stakeholders A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Stakeholders B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  const newChange = (org: string) => createChange(db, org, { name: "New CRM", description: null, startDate: "2027-01-10", goLiveDate: null });

  it("adds, lists most influential first, and keeps each move", async () => {
    const changeId = await newChange(orgA);
    const sales = (await createStakeholder(db, orgA, changeId, person()))!;
    await createStakeholder(db, orgA, changeId, person({ name: "Team leads", group: null, influence: 3, support: 4 }));

    let list = (await listStakeholders(db, orgA, changeId))!;
    expect(list.map((s) => [s.name, s.influence, s.support, s.previous])).toEqual([
      ["Head of Sales", 5, 2, null],
      ["Team leads", 3, 4, null],
    ]);

    // Editing only the notes is not a move.
    expect(await updateStakeholder(db, orgA, changeId, sales, person({ notes: "Met on Monday." }))).toBe(true);
    expect(await db.select().from(stakeholderMove).where(eq(stakeholderMove.stakeholderId, sales))).toHaveLength(1);

    // A new place on the grid is.
    expect(await updateStakeholder(db, orgA, changeId, sales, person({ support: 4 }))).toBe(true);
    list = (await listStakeholders(db, orgA, changeId))!;
    expect(list[0]).toMatchObject({ name: "Head of Sales", support: 4, previous: { influence: 5, support: 2 } });
    expect(list[0].placedAt.getTime()).toBeGreaterThanOrEqual(list[0].previous!.recordedAt.getTime());
    expect(await getStakeholder(db, orgA, changeId, sales)).toMatchObject({ notes: "Worried about quarter-end.", support: 4 });
  });

  it("never reads or changes another organization's map", async () => {
    const changeId = await newChange(orgA);
    const id = (await createStakeholder(db, orgA, changeId, person()))!;
    expect(await listStakeholders(db, orgB, changeId)).toBeNull();
    expect(await getStakeholder(db, orgB, changeId, id)).toBeNull();
    expect(await createStakeholder(db, orgB, changeId, person())).toBeNull();
    expect(await updateStakeholder(db, orgB, changeId, id, person({ support: 5 }))).toBe(false);
    expect(await deleteStakeholder(db, orgB, changeId, id)).toBe(false);
    // Nor through another change of one's own.
    const otherChange = await newChange(orgA);
    expect(await updateStakeholder(db, orgA, otherChange, id, person({ support: 5 }))).toBe(false);
    expect((await getStakeholder(db, orgA, changeId, id))?.support).toBe(2);
  });

  it("deletes a stakeholder with its moves, and every stakeholder with its change", async () => {
    const changeId = await newChange(orgA);
    const one = (await createStakeholder(db, orgA, changeId, person()))!;
    const two = (await createStakeholder(db, orgA, changeId, person({ name: "Finance lead" })))!;
    expect(await deleteStakeholder(db, orgA, changeId, one)).toBe(true);
    expect(await db.select().from(stakeholderMove).where(eq(stakeholderMove.stakeholderId, one))).toEqual([]);
    expect(await deleteChange(db, orgA, changeId)).toBe(true);
    expect(await db.select().from(stakeholder).where(eq(stakeholder.id, two))).toEqual([]);
    expect(await db.select().from(stakeholderMove).where(eq(stakeholderMove.stakeholderId, two))).toEqual([]);
  });
});
