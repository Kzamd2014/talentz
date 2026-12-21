/**
 * Optional fairness fields against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI): at most three, only their own choices,
 * values deleted with the field or the person, in the person's download.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { fairnessValue, organization } from "@/db/schema";
import {
  addFairnessField,
  fairnessValuesFor,
  getPersonFairness,
  listFairnessFields,
  parseChoices,
  removeFairnessField,
  setPersonFairness,
  updateFairnessChoices,
} from "./fairness-fields";
import { addPerson, exportPerson, removePerson } from "./people";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("parseChoices", () => {
  it("takes one per line or comma-separated, tidied, without repeats", () => {
    expect(parseChoices(" Woman\nMan, man ,\n\nPrefer  not to say")).toEqual(["Woman", "Man", "Prefer not to say"]);
  });
});

describe.skipIf(!hasDb)("fairness fields (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  const email = (n: string) => `${n}-${crypto.randomUUID().slice(0, 6)}@fair.test`;

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Fair A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Fair B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function newPerson(org = orgA) {
    const p = await addPerson(db, org, { name: "Kim", email: email("kim"), jobTitle: null, teamId: null, level: "Manager", location: "Leeds" });
    if (!p.ok) throw new Error(p.reason);
    return p.id;
  }

  it("allows up to three fields with at least two choices and distinct names", async () => {
    expect(await addFairnessField(db, orgA, { name: " ", choices: "One" })).toMatchObject({ ok: false, errors: { name: expect.any(String), choices: expect.any(String) } });
    const gender = await addFairnessField(db, orgA, { name: "Gender", choices: "Woman\nMan\nAnother way\nPrefer not to say" });
    expect(gender.ok).toBe(true);
    expect(await addFairnessField(db, orgA, { name: "gender", choices: "A\nB" })).toMatchObject({ ok: false, errors: { name: expect.any(String) } });
    await addFairnessField(db, orgA, { name: "Age band", choices: "Under 30\n30 to 49\n50 and over" });
    await addFairnessField(db, orgA, { name: "Caring", choices: "Yes\nNo" });
    expect(await addFairnessField(db, orgA, { name: "Fourth", choices: "A\nB" })).toEqual({ ok: false, reason: "too-many" });
    expect((await listFairnessFields(db, orgA)).map((f) => f.name)).toEqual(["Gender", "Age band", "Caring"]);
    expect(await listFairnessFields(db, orgB)).toEqual([]);
  });

  it("stores only a field's own choices, for the organization's own people", async () => {
    const [gender, age] = await listFairnessFields(db, orgA);
    const kim = await newPerson();
    expect(await setPersonFairness(db, orgA, kim, { [gender.id]: "Woman", [age.id]: "Under 30" })).toBe("ok");
    expect(await getPersonFairness(db, orgA, kim)).toEqual({ [gender.id]: "Woman", [age.id]: "Under 30" });
    expect(await setPersonFairness(db, orgA, kim, { [gender.id]: "Robot" })).toBe("bad-value");
    expect(await setPersonFairness(db, orgB, kim, { [gender.id]: "Man" })).toBe("not-found");
    const other = await newPerson(orgB);
    expect(await setPersonFairness(db, orgB, other, { [gender.id]: "Man" })).toBe("bad-value");
    expect(await getPersonFairness(db, orgB, kim)).toEqual({});
    // Clearing a value.
    expect(await setPersonFairness(db, orgA, kim, { [age.id]: "" })).toBe("ok");
    expect(await getPersonFairness(db, orgA, kim)).toEqual({ [gender.id]: "Woman" });
    expect((await fairnessValuesFor(db, orgA, [kim])).get(kim)).toEqual({ [gender.id]: "Woman" });
    expect((await fairnessValuesFor(db, orgB, [kim])).get(kim)).toBeUndefined();
  });

  it("puts level, location and fairness values in the person's download", async () => {
    const [gender] = await listFairnessFields(db, orgA);
    const kim = await newPerson();
    await setPersonFairness(db, orgA, kim, { [gender.id]: "Prefer not to say" });
    const data = await exportPerson(db, orgA, kim);
    expect(data?.person).toMatchObject({ level: "Manager", location: "Leeds" });
    expect(data?.fairnessFields).toEqual([{ field: "Gender", value: "Prefer not to say" }]);
  });

  it("deletes values when a choice is taken away, the field is removed, or the person is removed", async () => {
    const [gender, , caring] = await listFairnessFields(db, orgA);
    const ana = await newPerson();
    const ben = await newPerson();
    await setPersonFairness(db, orgA, ana, { [gender.id]: "Man", [caring.id]: "Yes" });
    await setPersonFairness(db, orgA, ben, { [gender.id]: "Woman", [caring.id]: "No" });
    expect(await updateFairnessChoices(db, orgA, gender.id, "Woman\nPrefer not to say")).toMatchObject({ ok: true });
    expect(await getPersonFairness(db, orgA, ana)).toEqual({ [caring.id]: "Yes" });
    expect(await updateFairnessChoices(db, orgB, gender.id, "A\nB")).toEqual({ ok: false, reason: "not-found" });

    expect(await removeFairnessField(db, orgB, caring.id)).toBeNull();
    const removed = await removeFairnessField(db, orgA, caring.id);
    expect(removed).toEqual({ name: "Caring", values: 2 });
    expect(await db.select().from(fairnessValue).where(eq(fairnessValue.fieldId, caring.id))).toEqual([]);

    await removePerson(db, orgA, ben);
    expect(await db.select().from(fairnessValue).where(eq(fairnessValue.personId, ben))).toEqual([]);
  });
});
