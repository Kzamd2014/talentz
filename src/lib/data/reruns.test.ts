/**
 * Reruns and comparison against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI).
 */
import { asc, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, competency, invite, item, organization, response } from "@/db/schema";
import { parsePeople } from "@/lib/invites/parse";
import { createAssessment, listTemplates } from "./builder";
import { addInvites } from "./invites";
import { createRerun, getComparison } from "./reruns";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("reruns and comparison (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Rerun A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Rerun B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function openPulse() {
    const pulse = (await listTemplates(db, orgA)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgA, pulse.id, "Rerun test"))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    return id;
  }

  async function addResponses(assessmentId: string, count: number, rating: number) {
    const items = await db.select().from(item).where(eq(item.assessmentId, assessmentId));
    for (let n = 0; n < count; n++) {
      const [r] = await db.insert(response).values({ assessmentId, groupTag: null, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values(
        items.filter((i) => i.type === "rating").map((i) => ({ responseId: r.id, itemId: i.id, rating, dontKnow: false, comment: null })),
      );
    }
  }

  const shape = async (id: string) => {
    const comps = await db.select().from(competency).where(eq(competency.assessmentId, id)).orderBy(asc(competency.position));
    const items = await db.select().from(item).where(eq(item.assessmentId, id)).orderBy(asc(item.position));
    const compName = new Map(comps.map((c) => [c.id, c.name]));
    return {
      comps: comps.map((c) => [c.name, c.description, c.targetLevel, c.position]),
      items: items.map((i) => [i.type, i.text, i.allowDontKnow, i.position, i.competencyId ? compName.get(i.competencyId) : null]),
    };
  };

  it("copies questions and targets into a new draft round, without people or answers", async () => {
    const id = await openPulse();
    await db.update(competency).set({ targetLevel: "4.25" }).where(eq(competency.assessmentId, id));
    await addInvites(db, orgA, id, parsePeople("ana@example.com").people);
    await addResponses(id, 5, 3);

    const result = await createRerun(db, orgA, id);
    if (!result.ok) throw new Error(result.reason);
    const [created] = await db.select().from(assessment).where(eq(assessment.id, result.id));
    expect(created).toMatchObject({ orgId: orgA, name: "Rerun test", status: "draft", round: 2, parentAssessmentId: id, closeAt: null });
    expect(await shape(result.id)).toEqual(await shape(id));
    expect((await shape(result.id)).comps[0][2]).toBe("4.25");
    expect(await db.select().from(invite).where(eq(invite.assessmentId, result.id))).toEqual([]);
    expect(await db.select().from(response).where(eq(response.assessmentId, result.id))).toEqual([]);

    // A third round counts on.
    await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, result.id));
    const third = await createRerun(db, orgA, result.id);
    expect(third.ok && (await db.select().from(assessment).where(eq(assessment.id, third.id)))[0].round).toBe(3);
  });

  it("refuses drafts and other organizations' assessments", async () => {
    const pulse = (await listTemplates(db, orgA)).find((t) => t.name.includes("Engagement"))!;
    const draft = (await createAssessment(db, orgA, pulse.id, "Draft"))!;
    expect(await createRerun(db, orgA, draft)).toEqual({ ok: false, reason: "draft" });
    const id = await openPulse();
    expect(await createRerun(db, orgB, id)).toEqual({ ok: false, reason: "not-found" });
    expect(await getComparison(db, orgB, id)).toEqual({ state: "none" });
  });

  it("compares rounds only when both pass the floor", async () => {
    const first = await openPulse();
    expect(await getComparison(db, orgA, first)).toEqual({ state: "none" });
    await addResponses(first, 4, 2);
    const second = await createRerun(db, orgA, first);
    if (!second.ok) throw new Error(second.reason);
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, second.id));
    await addResponses(second.id, 6, 4);

    // Round 1 has only 4 responses: nothing from it is shown.
    const withheld = await getComparison(db, orgA, second.id);
    expect(withheld).toEqual({ state: "withheld", round: 1 });
    expect(JSON.stringify(withheld)).not.toMatch(/2\.00|before/);

    await addResponses(first, 1, 2);
    const ready = await getComparison(db, orgA, second.id);
    if (ready.state !== "ready") throw new Error(ready.state);
    expect(ready.round).toBe(1);
    expect(ready.responses).toBe(5);
    expect(ready.overall).toEqual({ name: "Overall", before: 2, after: 4, change: 2 });
    expect(ready.rows.map((r) => [r.name, r.change])).toEqual([
      ["Clarity", 2],
      ["Support", 2],
      ["Growth", 2],
      ["Workload and belonging", 2],
    ]);

    // And the later round must pass the floor too.
    const third = await createRerun(db, orgA, second.id);
    if (!third.ok) throw new Error(third.reason);
    await addResponses(third.id, 3, 5);
    expect(await getComparison(db, orgA, third.id)).toEqual({ state: "withheld", round: 2 });
  });
  it("withholds the comparison when either round has 4 responses and the other 5", async () => {
    // Earlier round 4, later round 5.
    const a1 = await openPulse();
    await addResponses(a1, 4, 2);
    const a2 = await createRerun(db, orgA, a1);
    if (!a2.ok) throw new Error(a2.reason);
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, a2.id));
    await addResponses(a2.id, 5, 4);
    const first = await getComparison(db, orgA, a2.id);
    expect(first).toEqual({ state: "withheld", round: 1 });

    // Earlier round 5, later round 4.
    const b1 = await openPulse();
    await addResponses(b1, 5, 2);
    const b2 = await createRerun(db, orgA, b1);
    if (!b2.ok) throw new Error(b2.reason);
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, b2.id));
    await addResponses(b2.id, 4, 4);
    const second = await getComparison(db, orgA, b2.id);
    expect(second).toEqual({ state: "withheld", round: 1 });

    // No score from either side leaks in the withheld result.
    for (const c of [first, second]) expect(JSON.stringify(c)).not.toMatch(/before|after|change|2|4\./);
  });
});
