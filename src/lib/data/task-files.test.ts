/**
 * What goes into a task file, against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, item, organization, response, stakeholder } from "@/db/schema";
import { createAssessment, listTemplates } from "./builder";
import { saveChangePlan } from "./change-plan";
import { setReportShowsMap } from "./change-report";
import { createChange } from "./changes";
import { savePlan } from "./plan";
import { createStakeholder } from "./stakeholders";
import { planTasks } from "./task-files";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("task files (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Tasks A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Tasks B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function pulseWith(responses: number) {
    const pulse = (await listTemplates(db, orgA)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgA, pulse.id, "Task test"))!;
    const [rating] = (await db.select().from(item).where(eq(item.assessmentId, id))).filter((i) => i.type === "rating");
    for (let n = 0; n < responses; n++) {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag: null, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values({ responseId: r.id, itemId: rating.id, rating: 2, dontKnow: false, comment: null });
    }
    return id;
  }

  async function changeWithPriya() {
    const changeId = await createChange(db, orgA, { name: "New rota", description: null, startDate: "2027-01-10", goLiveDate: null });
    await createStakeholder(db, orgA, changeId, { name: "Priya Shah", group: "Finance", notes: null, influence: 5, support: 1, action: null, actionOwner: null });
    return changeId;
  }

  it("gives a saved action plan, only to its own organization", async () => {
    const id = await pulseWith(5);
    expect(await planTasks(db, orgA, "action-plan", id)).toBeNull();
    await savePlan(db, orgA, id, { items: [{ id: "x", title: "Agree priorities", owner: "Kim", status: "done" }] });
    expect(await planTasks(db, orgA, "action-plan", id)).toEqual({ tasks: [{ title: "Agree priorities", owner: "Kim" }], leftOut: [] });
    expect(await planTasks(db, orgB, "action-plan", id)).toBeNull();
  });

  it("gives nothing for an action plan under the anonymity floor", async () => {
    expect(await planTasks(db, orgA, "action-plan", await pulseWith(4))).toBeNull();
  });

  it("gives a saved change plan with its stages, only to its own organization", async () => {
    const changeId = await changeWithPriya();
    expect(await planTasks(db, orgA, "change-plan", changeId)).toBeNull();
    await saveChangePlan(db, orgA, changeId, { items: [{ stage: "launch", title: "Huddles", due: "1 March 2027" }] });
    expect(await planTasks(db, orgA, "change-plan", changeId)).toEqual({ tasks: [{ title: "Huddles", due: "1 March 2027", stage: "Launch" }], leftOut: [] });
    expect(await planTasks(db, orgB, "change-plan", changeId)).toBeNull();
  });

  it("always leaves out actions about people on the stakeholder map, even when the report shows it", async () => {
    const changeId = await changeWithPriya();
    await saveChangePlan(db, orgA, changeId, {
      items: [
        { stage: "prepare", title: "Win support", detail: "High influence", stakeholder: true },
        { stage: "prepare", title: "Coffee with priya shah" },
        { stage: "launch", title: "Huddles" },
      ],
    });
    await setReportShowsMap(db, orgA, changeId, true);
    expect(await planTasks(db, orgA, "change-plan", changeId)).toEqual({ tasks: [{ title: "Huddles", stage: "Launch" }], leftOut: ["Win support", "Coffee with priya shah"] });
  });

  /** The code the map gave Priya, as pseudonymous mode shows it. */
  const codeOf = async (changeId: string) => (await db.select({ code: stakeholder.code }).from(stakeholder).where(eq(stakeholder.changeId, changeId)))[0].code;

  it("catches a first name, a short name or a code typed by hand", async () => {
    const changeId = await changeWithPriya();
    const code = await codeOf(changeId);
    await createStakeholder(db, orgA, changeId, { name: "Bo", group: null, notes: null, influence: 3, support: 3, action: null, actionOwner: null });
    const named = ["Coffee with Priya", "Meet Bo", `Coffee with ${code}`];
    await saveChangePlan(db, orgA, changeId, { items: ["Huddles", ...named].map((title) => ({ stage: "launch", title })) });
    expect(await planTasks(db, orgA, "change-plan", changeId)).toEqual({ tasks: [{ title: "Huddles", stage: "Launch" }], leftOut: named });
  });

  it("catches real names in pseudonymous mode too", async () => {
    const changeId = await changeWithPriya();
    const code = await codeOf(changeId);
    await saveChangePlan(db, orgA, changeId, {
      items: [{ stage: "prepare", title: "Coffee with Priya Shah" }, { stage: "prepare", title: "Lunch", detail: "With Priya" }, { stage: "launch", title: "Huddles" }],
    });
    await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, orgA));
    try {
      expect(await planTasks(db, orgA, "change-plan", changeId)).toEqual({ tasks: [{ title: "Huddles", stage: "Launch" }], leftOut: [`Coffee with ${code}`, "Lunch"] });
    } finally {
      await db.update(organization).set({ pseudonymous: false }).where(eq(organization.id, orgA));
    }
  });
});
