/**
 * Adoption tracking against a real Postgres (skipped without DATABASE_URL;
 * always runs in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { adoptionMeasure, adoptionValue, organization } from "@/db/schema";
import { createMeasure, deleteMeasure, deleteValue, getMeasure, listMeasures, recordValues, updateMeasure } from "./adoption";
import { createChange, deleteChange } from "./changes";

const hasDb = Boolean(process.env.DATABASE_URL);
const teams = { name: "Teams on the new rota", unit: "%", target: 80 };

describe.skipIf(!hasDb)("adoption (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Adoption A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Adoption B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  const newChange = (org: string) => createChange(db, org, { name: "New rota", description: null, startDate: "2027-01-10", goLiveDate: null });

  it("adds measures, records values by date, and replaces a day's value", async () => {
    const changeId = await newChange(orgA);
    const id = (await createMeasure(db, orgA, changeId, teams))!;
    await createMeasure(db, orgA, changeId, { name: "Help desk tickets", unit: null, target: null });
    expect(await recordValues(db, orgA, changeId, id, [{ recordedOn: "2027-02-01", value: 40 }, { recordedOn: "2027-01-01", value: 20 }])).toBe(2);
    expect(await recordValues(db, orgA, changeId, id, [{ recordedOn: "2027-02-01", value: 45 }])).toBe(1);

    const list = (await listMeasures(db, orgA, changeId))!;
    expect(list.map((m) => m.name)).toEqual(["Teams on the new rota", "Help desk tickets"]);
    expect(list[0]).toMatchObject({ unit: "%", target: 80 });
    expect(list[0].values.map((v) => [v.recordedOn, v.value])).toEqual([
      ["2027-01-01", 20],
      ["2027-02-01", 45],
    ]);
    expect(list[1].values).toEqual([]);

    expect(await updateMeasure(db, orgA, changeId, id, { ...teams, target: 90 })).toBe(true);
    expect((await getMeasure(db, orgA, changeId, id))?.target).toBe(90);
    expect(await deleteValue(db, orgA, changeId, id, list[0].values[0].id)).toBe(true);
    expect((await listMeasures(db, orgA, changeId))![0].values).toHaveLength(1);
  });

  it("never reads or changes another organization's measures", async () => {
    const changeId = await newChange(orgA);
    const id = (await createMeasure(db, orgA, changeId, teams))!;
    await recordValues(db, orgA, changeId, id, [{ recordedOn: "2027-01-01", value: 20 }]);
    const [value] = (await listMeasures(db, orgA, changeId))![0].values;
    expect(await listMeasures(db, orgB, changeId)).toBeNull();
    expect(await createMeasure(db, orgB, changeId, teams)).toBeNull();
    expect(await getMeasure(db, orgB, changeId, id)).toBeNull();
    expect(await updateMeasure(db, orgB, changeId, id, { ...teams, name: "Taken" })).toBe(false);
    expect(await recordValues(db, orgB, changeId, id, [{ recordedOn: "2027-01-01", value: 99 }])).toBeNull();
    expect(await deleteValue(db, orgB, changeId, id, value.id)).toBe(false);
    expect(await deleteMeasure(db, orgB, changeId, id)).toBe(false);
    // Nor through another change of one's own.
    const other = await newChange(orgA);
    expect(await recordValues(db, orgA, other, id, [{ recordedOn: "2027-01-01", value: 99 }])).toBeNull();
    expect((await listMeasures(db, orgA, changeId))![0]).toMatchObject({ name: teams.name, values: [expect.objectContaining({ value: 20 })] });
  });

  it("deletes values with their measure, and measures with their change", async () => {
    const changeId = await newChange(orgA);
    const one = (await createMeasure(db, orgA, changeId, teams))!;
    const two = (await createMeasure(db, orgA, changeId, teams))!;
    await recordValues(db, orgA, changeId, one, [{ recordedOn: "2027-01-01", value: 1 }]);
    await recordValues(db, orgA, changeId, two, [{ recordedOn: "2027-01-01", value: 1 }]);
    expect(await deleteMeasure(db, orgA, changeId, one)).toBe(true);
    expect(await db.select().from(adoptionValue).where(eq(adoptionValue.measureId, one))).toEqual([]);
    await deleteChange(db, orgA, changeId);
    expect(await db.select().from(adoptionMeasure).where(eq(adoptionMeasure.id, two))).toEqual([]);
    expect(await db.select().from(adoptionValue).where(eq(adoptionValue.measureId, two))).toEqual([]);
  });
});
