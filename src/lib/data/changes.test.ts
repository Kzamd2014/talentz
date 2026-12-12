/**
 * Changes against a real Postgres (skipped without DATABASE_URL; always
 * runs in CI): org scoping for the change and every assessment it touches.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { assessment, change, organization } from "@/db/schema";
import { createAssessment, listTemplates } from "./builder";
import {
  attachAssessment,
  createChange,
  deleteChange,
  detachAssessment,
  getAssessmentChange,
  getChange,
  listChanges,
  listUnattachedAssessments,
  setRoundLabel,
  updateChange,
} from "./changes";
import { createRerun } from "./reruns";

const hasDb = Boolean(process.env.DATABASE_URL);
const details = { name: "New CRM", description: "Sales moves to one system.", startDate: "2027-01-10", goLiveDate: "2027-04-01" };

describe.skipIf(!hasDb)("changes (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Changes A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Changes B" }).returning();
  });
  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  const newAssessment = async (orgId: string, name: string) => {
    const pulse = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    return (await createAssessment(db, orgId, pulse.id, name))!;
  };

  it("creates a change, attaches assessments with labels, and lists them in order", async () => {
    const id = await createChange(db, orgA, details);
    const baseline = await newAssessment(orgA, "Baseline pulse");
    const later = await newAssessment(orgA, "Later pulse");
    expect(await attachAssessment(db, orgA, id, baseline, "Baseline")).toBe(true);
    expect(await attachAssessment(db, orgA, id, later, null)).toBe(true);
    expect(await setRoundLabel(db, orgA, id, later, "After go-live")).toBe(true);

    const got = await getChange(db, orgA, id);
    expect(got).toMatchObject({ name: "New CRM", startDate: "2027-01-10", goLiveDate: "2027-04-01" });
    expect(got!.assessments.map((a) => [a.name, a.roundLabel, a.responses])).toEqual([
      ["Baseline pulse", "Baseline", 0],
      ["Later pulse", "After go-live", 0],
    ]);
    expect(await getAssessmentChange(db, orgA, baseline)).toEqual({ id, name: "New CRM", roundLabel: "Baseline" });
    expect((await listUnattachedAssessments(db, orgA)).map((a) => a.id)).not.toContain(baseline);
    expect((await listChanges(db, orgA)).find((c) => c.id === id)).toMatchObject({ assessments: 2 });

    // A new round of an assessment in a change stays in the change.
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, baseline));
    const rerun = await createRerun(db, orgA, baseline);
    if (!rerun.ok) throw new Error(rerun.reason);
    expect((await getChange(db, orgA, id))!.assessments.map((a) => a.id)).toContain(rerun.id);

    expect(await detachAssessment(db, orgA, id, later)).toBe(true);
    const [row] = await db.select().from(assessment).where(eq(assessment.id, later));
    expect([row.changeId, row.roundLabel]).toEqual([null, null]);
  });

  it("never reads or changes another organization's changes or assessments", async () => {
    const mine = await createChange(db, orgA, details);
    const theirs = await createChange(db, orgB, { ...details, name: "Their change" });
    const myAssessment = await newAssessment(orgA, "Mine");
    const theirAssessment = await newAssessment(orgB, "Theirs");

    expect(await getChange(db, orgB, mine)).toBeNull();
    expect((await listChanges(db, orgB)).map((c) => c.id)).not.toContain(mine);
    expect(await updateChange(db, orgB, mine, { ...details, name: "Hacked" })).toBe(false);
    expect(await deleteChange(db, orgB, mine)).toBe(false);
    // Neither side of an attach may belong to someone else.
    expect(await attachAssessment(db, orgA, mine, theirAssessment, null)).toBe(false);
    expect(await attachAssessment(db, orgA, theirs, myAssessment, null)).toBe(false);
    expect(await attachAssessment(db, orgB, mine, myAssessment, null)).toBe(false);
    await attachAssessment(db, orgA, mine, myAssessment, "Baseline");
    expect(await setRoundLabel(db, orgB, mine, myAssessment, "x")).toBe(false);
    expect(await detachAssessment(db, orgB, mine, myAssessment)).toBe(false);
    expect(await getAssessmentChange(db, orgB, myAssessment)).toBeNull();
    expect((await listUnattachedAssessments(db, orgB)).map((a) => a.id)).not.toContain(myAssessment);
    const [still] = await db.select().from(change).where(eq(change.id, mine));
    expect(still.name).toBe("New CRM");
  });

  it("deleting a change keeps its assessments, on their own", async () => {
    const id = await createChange(db, orgA, details);
    const a = await newAssessment(orgA, "Keep me");
    await attachAssessment(db, orgA, id, a, "Baseline");
    expect(await deleteChange(db, orgA, id)).toBe(true);
    const [row] = await db.select().from(assessment).where(eq(assessment.id, a));
    expect(row.changeId).toBeNull();
    expect(await getChange(db, orgA, id)).toBeNull();
  });
});
