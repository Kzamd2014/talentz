/**
 * Action plans against a real Postgres (skipped without DATABASE_URL; always
 * runs in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, item, organization, response } from "@/db/schema";
import { createAssessment, listTemplates } from "./builder";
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
    expect(view.state === "ready" && view.saved && view.plan).toEqual(edited);
    expect((await getSavedPlan(db, orgA, id))!.content).toEqual(edited);

    // Saving again replaces it.
    expect(await savePlan(db, orgA, id, { items: [{ title: "Only this" }] })).toEqual({ ok: true });
    expect((await getSavedPlan(db, orgA, id))!.content).toEqual({ items: [{ title: "Only this" }] });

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
    expect((await getSavedPlan(db, orgA, id))!.content).toEqual({ items: [{ title: "Ours" }] });
  });
});
