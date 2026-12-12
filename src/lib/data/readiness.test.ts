/**
 * Readiness view data against a real Postgres (skipped without DATABASE_URL;
 * always runs in CI). Every figure must come through getResults, so the
 * 5-response floor and group withholding carry over.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, item, organization, response, template } from "@/db/schema";
import { createAssessment, listTemplates } from "./builder";
import { attachAssessment, createChange } from "./changes";
import { getReadinessOverTime, hasReadinessView, READINESS_TEMPLATE_KEY } from "./readiness";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("readiness (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Readiness A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Readiness B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function openPulse(org: string, name: string) {
    const pulse = (await listTemplates(db, org)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, org, pulse.id, name))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    return id;
  }

  async function addResponses(assessmentId: string, count: number, rating: number, groupTag: string | null = null) {
    const items = await db.select().from(item).where(eq(item.assessmentId, assessmentId));
    for (let n = 0; n < count; n++) {
      const [r] = await db.insert(response).values({ assessmentId, groupTag, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values(
        items.filter((i) => i.type === "rating").map((i) => ({ responseId: r.id, itemId: i.id, rating, dontKnow: false, comment: null })),
      );
    }
  }

  const newChange = (org: string) => createChange(db, org, { name: "New CRM", description: null, startDate: "2027-01-10", goLiveDate: null });

  it("offers the view only for assessments in a change or built from the readiness template", async () => {
    const plain = await openPulse(orgA, "Plain");
    expect(await hasReadinessView(db, orgA, plain)).toBe(false);

    const changeId = await newChange(orgA);
    await attachAssessment(db, orgA, changeId, plain, "Baseline");
    expect(await hasReadinessView(db, orgA, plain)).toBe(true);
    // Never for another organization.
    expect(await hasReadinessView(db, orgB, plain)).toBe(false);

    const other = await openPulse(orgA, "Template keyed");
    const [{ templateId }] = await db.select({ templateId: assessment.templateId }).from(assessment).where(eq(assessment.id, other));
    const [t] = await db.select().from(template).where(eq(template.id, templateId!));
    const [readinessTemplate] = await db
      .insert(template)
      .values({ ...t, id: undefined, key: READINESS_TEMPLATE_KEY, orgId: orgA, name: "Readiness copy" })
      .returning();
    await db.update(assessment).set({ templateId: readinessTemplate.id }).where(eq(assessment.id, other));
    expect(await hasReadinessView(db, orgA, other)).toBe(true);
  });

  it("withholds movement unless both rounds pass the floor, in either order", async () => {
    const changeId = await newChange(orgA);
    const first = await openPulse(orgA, "Round one");
    const second = await openPulse(orgA, "Round two");
    await attachAssessment(db, orgA, changeId, first, "Baseline");
    await attachAssessment(db, orgA, changeId, second, "Mid-point");

    await addResponses(first, 5, 2);
    await addResponses(second, 4, 4);
    let over = await getReadinessOverTime(db, orgA, changeId);
    expect(over.rounds.map((r) => [r.label, r.state, r.responses])).toEqual([
      ["Baseline", "ready", 5],
      ["Mid-point", "locked", 4],
    ]);
    expect(over.steps).toEqual([{ from: first, to: second, state: "withheld" }]);
    expect(JSON.stringify(over.rounds[1])).not.toMatch(/overall/);

    // A fifth response unlocks the comparison.
    await addResponses(second, 1, 4);
    over = await getReadinessOverTime(db, orgA, changeId);
    const step = over.steps[0];
    expect(step.state).toBe("ready");
    if (step.state === "ready") expect(step.overall).toMatchObject({ before: 2, after: 4, change: 2 });

    // The other order: a later round at 5 against an earlier one at 4.
    const changeTwo = await newChange(orgA);
    const early = await openPulse(orgA, "Early");
    const late = await openPulse(orgA, "Late");
    await attachAssessment(db, orgA, changeTwo, early, null);
    await attachAssessment(db, orgA, changeTwo, late, null);
    await addResponses(early, 4, 3);
    await addResponses(late, 5, 3);
    over = await getReadinessOverTime(db, orgA, changeTwo);
    expect(over.steps).toEqual([{ from: early, to: late, state: "withheld" }]);
    expect(over.rounds[0]).toMatchObject({ state: "locked", needed: 5 });
  });

  it("shows nothing from another organization's change", async () => {
    const changeId = await newChange(orgA);
    const id = await openPulse(orgA, "Private");
    await attachAssessment(db, orgA, changeId, id, null);
    await addResponses(id, 5, 4);
    expect(await getReadinessOverTime(db, orgB, changeId)).toEqual({ rounds: [], steps: [] });
  });
});
