/**
 * Action plans against a real Postgres (skipped without DATABASE_URL; always
 * runs in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { actionPlan, answer, item, organization, planActionProgress, response } from "@/db/schema";
import { createAssessment, listTemplates } from "./builder";
import { writeProgress } from "./plan-progress";
import { getPlan, getSavedPlan, resetPlan, savePlan } from "./plan";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("action plans (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Plan A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Plan B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function pulseWith(responses: number) {
    const pulse = (await listTemplates(db, orgA)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgA, pulse.id, "Plan test"))!;
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    for (let n = 0; n < responses; n++) {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag: null, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values(
        items.map((i) =>
          i.type === "rating"
            ? { responseId: r.id, itemId: i.id, rating: 2 + (n % 2), dontKnow: false, comment: null }
            : { responseId: r.id, itemId: i.id, rating: null, dontKnow: false, comment: "The workload is too much." },
        ),
      );
    }
    return id;
  }

  it("is locked below 5 responses, and can't be saved", async () => {
    const id = await pulseWith(4);
    expect(await getPlan(db, orgA, id)).toEqual({ state: "locked", responses: 4, needed: 5 });
    expect(await savePlan(db, orgA, id, { items: [{ title: "Sneaky" }] })).toEqual({
      ok: false,
      error: "An action plan can be made once 5 people have answered.",
    });
  });

  it("drafts a plan with the template's ideas once the floor is passed", async () => {
    const id = await pulseWith(5);
    const view = await getPlan(db, orgA, id);
    if (view.state !== "ready") throw new Error(view.state);
    expect(view.saved).toBe(false);
    // Every theme scores 2.4. Clarity and Support aim for 4 (gap 1.60), Growth and
    // Workload for 3.5 (gap 1.10): the two biggest gaps, then the first of the ties by name.
    expect(view.plan.items.map((i) => i.title)).toEqual([
      "Improve clarity",
      "Improve support",
      "Improve growth",
      "Follow up on comments about workload and time",
    ]);
    expect(view.plan.items[0].detail).toContain("Ideas: Agree the team's top three priorities");
    expect(await getSavedPlan(db, orgA, id)).toBeNull();
  });

  it("saves edits, shows them instead of the draft, and can start over", async () => {
    const id = await pulseWith(5);
    const edited = { items: [{ title: "Weekly priorities check", owner: "Team leads", due: "End of March" }, { title: "Fix laptops" }] };
    expect(await savePlan(db, orgA, id, edited)).toEqual({ ok: true });
    const view = await getPlan(db, orgA, id);
    expect(view.state === "ready" && view.saved && view.plan).toMatchObject(edited);
    expect((await getSavedPlan(db, orgA, id))!.content).toMatchObject(edited);

    // Saving again replaces it.
    expect(await savePlan(db, orgA, id, { items: [{ title: "Only this" }] })).toEqual({ ok: true });
    expect((await getSavedPlan(db, orgA, id))!.content).toMatchObject({ items: [{ title: "Only this" }] });

    expect(await resetPlan(db, orgA, id)).toBe(true);
    const fresh = await getPlan(db, orgA, id);
    expect(fresh.state === "ready" && fresh.saved).toBe(false);
  });

  it("never reads or changes another organization's plan", async () => {
    const id = await pulseWith(5);
    await savePlan(db, orgA, id, { items: [{ title: "Ours" }] });
    expect(await getPlan(db, orgB, id)).toEqual({ state: "not-found" });
    expect((await savePlan(db, orgB, id, { items: [{ title: "Theirs" }] })).ok).toBe(false);
    expect(await resetPlan(db, orgB, id)).toBe(false);
    expect(await getSavedPlan(db, orgB, id)).toBeNull();
    expect((await getSavedPlan(db, orgA, id))!.content).toMatchObject({ items: [{ title: "Ours" }] });
  });

  it("follows actions to done, and an edited plan never undoes a status set elsewhere", async () => {
    const id = await pulseWith(5);
    await savePlan(db, orgA, id, { items: [{ id: "x", title: "One" }, { id: "y", title: "Two", status: "in_progress" }] });
    const statuses = async () => {
      const saved = (await getSavedPlan(db, orgA, id))!;
      return saved.content.items.map((i) => [i.title, saved.progress[i.id].status]);
    };
    // Someone else finishes the first action, then an older copy of the plan is saved.
    const [{ id: planId }] = await db.select({ id: actionPlan.id }).from(actionPlan).where(eq(actionPlan.assessmentId, id));
    await writeProgress(db, "action-plan", planId, new Map([["x", "done"]]), new Date("2027-01-05T12:00:00Z"));
    await savePlan(db, orgA, id, { items: [{ id: "y", title: "Two, reworded" }, { id: "x", title: "One" }] });
    expect(await statuses()).toEqual([["Two, reworded", "in_progress"], ["One", "done"]]);
    // Done again keeps the first date; reopening clears it.
    await savePlan(db, orgA, id, { items: [{ id: "x", title: "One", status: "done" }, { id: "y", title: "Two" }] });
    expect((await getSavedPlan(db, orgA, id))!.progress.x).toEqual({ status: "done", doneOn: "2027-01-05" });
    await savePlan(db, orgA, id, { items: [{ id: "x", title: "One", status: "in_progress" }] });
    expect((await getSavedPlan(db, orgA, id))!.progress).toEqual({ x: { status: "in_progress", doneOn: null } });
    // Starting over forgets the statuses with the plan.
    await resetPlan(db, orgA, id);
    expect(await db.select().from(planActionProgress).where(eq(planActionProgress.actionPlanId, planId))).toEqual([]);
  });

  it("gives actions in a plan saved before ids a steady id that saving keeps", async () => {
    const id = await pulseWith(5);
    await db.insert(actionPlan).values({ assessmentId: id, generatedBy: "template", content: { items: [{ title: "Old one", due: "end of March" }, { title: "Old two" }] } });
    const view = await getPlan(db, orgA, id);
    if (view.state !== "ready") throw new Error(view.state);
    expect(view.plan.items).toEqual([{ id: "a0", title: "Old one", due: "end of March" }, { id: "a1", title: "Old two" }]);
    expect(view.progress).toEqual({});
    await savePlan(db, orgA, id, { items: [view.plan.items[1], view.plan.items[0]] });
    expect((await getSavedPlan(db, orgA, id))!.content.items.map((i) => i.id)).toEqual(["a1", "a0"]);
  });
});
