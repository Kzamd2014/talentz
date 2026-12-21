/**
 * Organizations are kept apart: one practitioner's organization can't read or
 * change another's data. Runs against a real Postgres when DATABASE_URL is set
 * (always in CI); skipped otherwise.
 */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { assessment, organization, user } from "@/db/schema";
import {
  deleteAssessment,
  getAssessment,
  listAssessments,
  renameAssessment,
} from "./assessments";
import { getImpact } from "./impact";
import { RESULTS_VERSION } from "./results";
import { createOrganizationForUser } from "./organizations";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("organization data separation (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const userA = `test-a-${randomUUID()}`;
  const userB = `test-b-${randomUUID()}`;
  let orgA = "";
  let orgB = "";
  let assessmentA = "";
  let assessmentB = "";

  beforeAll(async () => {
    await db.insert(user).values([
      { id: userA, name: "", email: `${userA}@example.com`, emailVerified: true },
      { id: userB, name: "", email: `${userB}@example.com`, emailVerified: true },
    ]);
    orgA = await createOrganizationForUser(db, userA, "Org A");
    orgB = await createOrganizationForUser(db, userB, "Org B");
    [{ id: assessmentA }] = await db
      .insert(assessment)
      .values({ orgId: orgA, name: "A's assessment" })
      .returning();
    [{ id: assessmentB }] = await db
      .insert(assessment)
      .values({ orgId: orgB, name: "B's assessment" })
      .returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(user).where(inArray(user.id, [userA, userB]));
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  it("lists only the organization's own assessments", async () => {
    const listA = await listAssessments(db, orgA);
    expect(listA.map((a) => a.id)).toEqual([assessmentA]);
    const listB = await listAssessments(db, orgB);
    expect(listB.map((a) => a.id)).toEqual([assessmentB]);
  });

  it("can't read another organization's assessment by id", async () => {
    expect(await getAssessment(db, orgA, assessmentB)).toBeNull();
    expect(await getAssessment(db, orgB, assessmentB)).not.toBeNull();
  });

  it("can't rename another organization's assessment", async () => {
    expect(await renameAssessment(db, orgA, assessmentB, "Hacked")).toBe(false);
    const [row] = await db.select().from(assessment).where(eq(assessment.id, assessmentB));
    expect(row.name).toBe("B's assessment");
  });

  it("can't delete another organization's assessment", async () => {
    expect(await deleteAssessment(db, orgA, assessmentB)).toBe(false);
    expect(await getAssessment(db, orgB, assessmentB)).not.toBeNull();
  });

  it("can change its own assessment", async () => {
    expect(await renameAssessment(db, orgA, assessmentA, "Renamed")).toBe(true);
    expect((await getAssessment(db, orgA, assessmentA))?.name).toBe("Renamed");
  });

  it("gives each practitioner one organization, even if setup runs twice", async () => {
    expect(await createOrganizationForUser(db, userA, "Another name")).toBe(orgA);
    const [row] = await db.select().from(organization).where(eq(organization.id, orgA));
    expect(row.name).toBe("Org A");
  });

  it("keeps impact figures to the organization's own", async () => {
    await db
      .update(assessment)
      .set({ resultsFrozenAt: new Date(), frozenResults: { version: RESULTS_VERSION, results: { state: "ready", name: "A", scores: { responses: 5, overall: { mean: 4, rated: 5, dontKnow: 0, distribution: [0, 0, 0, 5, 0] }, competencies: [] }, groups: [] } } })
      .where(eq(assessment.id, assessmentA));
    expect((await getImpact(db, orgA)).series).toHaveLength(1);
    expect((await getImpact(db, orgB)).series).toEqual([]);
  });
});
