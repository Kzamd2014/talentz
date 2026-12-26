/**
 * The Actions page's data against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { actionPlan, answer, assessment, item, organization, response } from "@/db/schema";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { createAssessment, listTemplates } from "./builder";
import { createComm } from "./change-comms";
import { saveChangePlan } from "./change-plan";
import { createChange } from "./changes";
import { savePlan } from "./plan";
import { listPlanActions, setActionStatus } from "./plan-actions";
import { createStakeholder } from "./stakeholders";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("plan actions (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  let survey = "";
  let small = "";
  let changeId = "";

  async function pulseWith(responses: number, name: string) {
    const pulse = (await listTemplates(db, orgA)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgA, pulse.id, name))!;
    const [rating] = (await db.select().from(item).where(eq(item.assessmentId, id))).filter((i) => i.type === "rating");
    for (let n = 0; n < responses; n++) {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag: null, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values({ responseId: r.id, itemId: rating.id, rating: 2, dontKnow: false, comment: null });
    }
    return id;
  }

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Actions A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Actions B" }).returning();
    survey = await pulseWith(5, "Pulse");
    await savePlan(db, orgA, survey, { items: [{ id: "s1", title: "No date" }, { id: "s2", title: "Phrase", due: "end of March" }, { id: "s3", title: "March", due: "2027-03-05", owner: "Kim" }] });
    // A plan stored for a survey under the floor, which saving refuses.
    small = await pulseWith(4, "Small");
    await db.insert(actionPlan).values({ assessmentId: small, generatedBy: "template", content: { items: [{ id: "x", title: "Hidden" }] } });
    changeId = await createChange(db, orgA, { name: "New rota", description: null, startDate: "2027-01-10", goLiveDate: null });
    await createStakeholder(db, orgA, changeId, { name: "Priya Shah", group: null, notes: null, influence: 5, support: 1, action: null, actionOwner: null });
    await saveChangePlan(db, orgA, changeId, { items: [{ id: "c1", stage: "prepare", title: "Win support from Priya Shah", due: "2027-02-01", stakeholder: true }] });
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  it("lists saved actions soonest first, never from a survey under the floor or another organization", async () => {
    const actions = await listPlanActions(db, orgA);
    expect(actions.map((a) => a.title)).toEqual(["Win support from Priya Shah", "March", "No date", "Phrase"]);
    expect(actions[0]).toMatchObject({ aboutStakeholder: true, source: { kind: "change-plan", id: changeId, name: "New rota" } });
    expect(actions[1]).toMatchObject({ owner: "Kim", dueOn: "2027-03-05", duePhrase: null, status: "not_started", source: { kind: "action-plan", name: "Pulse" } });
    expect(actions[3]).toMatchObject({ dueOn: null, duePhrase: "end of March" });
    expect(await listPlanActions(db, orgB)).toEqual([]);
  });

  it("doesn't open a survey's results, which would count as someone looking at them", async () => {
    const id = await pulseWith(6, "Still open");
    await db.insert(actionPlan).values({ assessmentId: id, generatedBy: "template", content: { items: [{ id: "o1", title: "From an open survey" }] } });
    const stored = () => db.select({ results: assessment.frozenResults, at: assessment.resultsFrozenAt }).from(assessment).where(eq(assessment.id, id));
    const before = await stored();
    expect((await listPlanActions(db, orgA)).map((a) => a.title)).toContain("From an open survey");
    expect(await stored()).toEqual(before);
    await db.delete(assessment).where(eq(assessment.id, id));
  });

  it("sets a status only for an action in the organization's own plan", async () => {
    expect(await setActionStatus(db, orgB, "action-plan", survey, "s3", "done")).toBe(false);
    expect(await setActionStatus(db, orgB, "change-plan", changeId, "c1", "done")).toBe(false);
    expect(await setActionStatus(db, orgA, "action-plan", survey, "nope", "done")).toBe(false);
    expect(await setActionStatus(db, orgA, "action-plan", small, "x", "done")).toBe(false);
    expect((await listPlanActions(db, orgA)).every((a) => a.status === "not_started")).toBe(true);
    expect(await setActionStatus(db, orgA, "action-plan", survey, "s3", "done")).toBe(true);
    expect(await setActionStatus(db, orgA, "change-plan", changeId, "c1", "in_progress")).toBe(true);
    const actions = await listPlanActions(db, orgA);
    expect(actions.find((a) => a.id === "s3")).toMatchObject({ status: "done", doneOn: isoDay(new Date()) });
    expect(actions.find((a) => a.id === "c1")).toMatchObject({ status: "in_progress", doneOn: null });
  });

  it("lists planned messages and training by date, and marks them done only in their own organization", async () => {
    const other = await createChange(db, orgA, { name: "New desks", description: null, startDate: "2027-01-10", goLiveDate: null });
    await createComm(db, orgA, other, { kind: "training", audience: "Sales", title: "Practice booking", sender: "Kim", channel: null, onDate: "2027-02-15", body: "Private wording" });
    const find = async () => (await listPlanActions(db, orgA)).find((a) => a.source.kind === "comms")!;
    const planned = await find();
    expect(planned).toMatchObject({ title: "Practice booking", owner: "Kim", dueOn: "2027-02-15", status: "not_started", comm: { kind: "training", audience: "Sales" }, source: { id: other, name: "New desks" } });
    expect(JSON.stringify(planned)).not.toContain("Private wording");
    const titles = (await listPlanActions(db, orgA)).map((a) => a.title);
    expect(titles.indexOf("Practice booking")).toBeLessThan(titles.indexOf("March"));
    expect(await listPlanActions(db, orgB)).toEqual([]);
    expect(await setActionStatus(db, orgB, "comms", other, planned.id, "done")).toBe(false);
    expect(await setActionStatus(db, orgA, "comms", changeId, planned.id, "done")).toBe(false);
    expect(await setActionStatus(db, orgA, "comms", other, "nope", "done")).toBe(false);
    expect(await setActionStatus(db, orgA, "comms", other, planned.id, "in_progress")).toBe(false);
    expect(await setActionStatus(db, orgA, "comms", other, planned.id, "done")).toBe(true);
    expect(await find()).toMatchObject({ status: "done", doneOn: isoDay(new Date()) });
    expect(await setActionStatus(db, orgA, "comms", other, planned.id, "not_started")).toBe(true);
    expect(await find()).toMatchObject({ status: "not_started", doneOn: null });
  });

  it("shows stakeholders by code in pseudonymous mode", async () => {
    await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, orgA));
    try {
      expect(JSON.stringify(await listPlanActions(db, orgA))).not.toContain("Priya");
    } finally {
      await db.update(organization).set({ pseudonymous: false }).where(eq(organization.id, orgA));
    }
  });
});
