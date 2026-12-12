/**
 * Change plans against a real Postgres (skipped without DATABASE_URL; always
 * runs in CI). The AI is a stand-in that records what it was sent.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, item, organization, response, template } from "@/db/schema";
import type { AiClient } from "@/lib/ai/provider";
import { createMeasure, recordValues } from "./adoption";
import { createAssessment } from "./builder";
import { attachAssessment, createChange } from "./changes";
import { changePlanInputs, draftAiChangePlan, getChangePlan, getSavedChangePlan, resetChangePlan, saveChangePlan } from "./change-plan";
import { READINESS_TEMPLATE_KEY } from "./readiness";
import { createStakeholder } from "./stakeholders";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("change plans (database)", () => {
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

  /** A change with a readiness round of `count` responses (Sales and Ops groups), a stakeholder to win over and a measure behind target. */
  async function setUp(count: number) {
    const changeId = await createChange(db, orgA, { name: "New rota", description: null, startDate: "2027-01-10", goLiveDate: "2027-03-01" });
    const [readiness] = await db.select().from(template).where(eq(template.key, READINESS_TEMPLATE_KEY));
    const id = (await createAssessment(db, orgA, readiness.id, "Rota readiness"))!;
    await attachAssessment(db, orgA, changeId, id, "Baseline");
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    for (let n = 0; n < count; n++) {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag: n % 2 ? "Sales" : "Ops", submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values(
        items.map((i) =>
          i.type === "rating"
            ? { responseId: r.id, itemId: i.id, rating: 2, dontKnow: false, comment: null }
            : { responseId: r.id, itemId: i.id, rating: null, dontKnow: false, comment: "More training before the switch, please." },
        ),
      );
    }
    await createStakeholder(db, orgA, changeId, {
      name: "Priya Shah",
      group: "Sales",
      notes: "Private: unhappy about targets",
      influence: 5,
      support: 1,
      action: "Lunch with Priya",
      actionOwner: "Kim",
    });
    const measure = (await createMeasure(db, orgA, changeId, { name: "Teams on the rota", unit: "%", target: 80 }))!;
    await recordValues(db, orgA, changeId, measure, [{ recordedOn: "2027-01-31", value: 30 }]);
    return changeId;
  }

  it("drafts from templates with no AI key, using the round only once it passes the floor", async () => {
    const locked = await setUp(4);
    let gathered = (await changePlanInputs(db, orgA, locked))!;
    expect(gathered.inputs.readiness).toBeNull();
    let view = (await getChangePlan(db, orgA, locked))!;
    expect(view.round).toBeNull();
    expect(view.plan.items.some((i) => i.title.startsWith("Strengthen"))).toBe(false);
    expect(view.plan.items.map((i) => i.title)).toContain("Win support from Priya Shah");
    // The AI gets no figures or themes from a round under the floor either.
    const lockedAi = vi.fn<AiClient["completeJson"]>(async () => JSON.stringify({ items: [{ stage: "prepare", title: "Meet early" }] }));
    expect((await draftAiChangePlan(db, orgA, locked, { completeJson: lockedAi })).ok).toBe(true);
    const lockedPrompt = lockedAi.mock.calls[0][0].prompt;
    expect(lockedPrompt).toContain("No readiness round has 5 or more responses yet.");
    expect(lockedPrompt).not.toContain("average");
    expect(lockedPrompt).toContain("No comment themes.");

    const ready = await setUp(5);
    gathered = (await changePlanInputs(db, orgA, ready))!;
    expect(gathered.inputs.readiness?.round).toBe("Baseline");
    view = (await getChangePlan(db, orgA, ready))!;
    expect(view).toMatchObject({ saved: false, round: "Baseline" });
    expect(view.plan.items.filter((i) => i.title.startsWith("Strengthen"))).toHaveLength(3);
    expect(view.plan.items.map((i) => i.title)).toContain("Lift teams on the rota");
    expect(await draftAiChangePlan(db, orgA, ready)).toEqual({ ok: false, error: "Add an AI provider in Settings first." });
  });

  it("sends the AI overall figures and stakeholder positions only, and falls back when it fails", async () => {
    const changeId = await setUp(5);
    const completeJson = vi.fn<AiClient["completeJson"]>(async () =>
      JSON.stringify({ items: [{ stage: "prepare", title: "Talk with the sales group", detail: "Influence is very high." }] }),
    );
    const result = await draftAiChangePlan(db, orgA, changeId, { completeJson });
    expect(result).toEqual({ ok: true, plan: { items: [{ stage: "prepare", title: "Talk with the sales group", detail: "Influence is very high." }] } });
    const sent = completeJson.mock.calls[0][0].prompt;
    expect(sent).toContain("Readiness by area (overall, all respondents, Baseline round):");
    expect(sent).toContain("- Stakeholder 1: very high influence, resisting");
    expect(sent).not.toContain("Sales");
    for (const secret of ["Priya", "Shah", "unhappy", "Lunch", "Kim", "More training before the switch", "Ops"]) {
      expect(sent).not.toContain(secret);
    }

    const failing: AiClient = { completeJson: async () => Promise.reject(new Error("503")) };
    const fallback = await draftAiChangePlan(db, orgA, changeId, failing);
    expect(fallback.ok).toBe(false);
    expect(!fallback.ok && fallback.plan?.items.length).toBeGreaterThan(0);
    const slow: AiClient = { completeJson: () => new Promise(() => {}) };
    const late = await draftAiChangePlan(db, orgA, changeId, slow, 50);
    expect(!late.ok && late.plan?.items.length).toBeGreaterThan(0);
    // Nothing is saved by drafting.
    expect(await getSavedChangePlan(db, orgA, changeId)).toBeNull();
  });

  it("uses the latest round that passes the floor, skipping a newer one under it", async () => {
    const changeId = await setUp(5);
    const [readiness] = await db.select().from(template).where(eq(template.key, READINESS_TEMPLATE_KEY));
    const later = (await createAssessment(db, orgA, readiness.id, "Rota readiness again"))!;
    await attachAssessment(db, orgA, changeId, later, "Mid-point");
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, later));
    for (let n = 0; n < 4; n++) await db.insert(response).values({ assessmentId: later, groupTag: "Sales", submittedOn: "2026-12-13" });
    const gathered = (await changePlanInputs(db, orgA, changeId))!;
    expect(gathered.inputs.readiness?.round).toBe("Baseline");
    const completeJson = vi.fn<AiClient["completeJson"]>(async () => JSON.stringify({ items: [{ stage: "prepare", title: "Meet early" }] }));
    await draftAiChangePlan(db, orgA, changeId, { completeJson });
    const sent = completeJson.mock.calls[0][0].prompt;
    expect(sent).toContain("Baseline round");
    expect(sent).not.toContain("Mid-point");
  });

  it("saves, resets and keeps each organization's plan to itself", async () => {
    const changeId = await setUp(5);
    const plan = { items: [{ stage: "launch", title: "Go-live huddles", owner: "Kim" }] };
    expect(await saveChangePlan(db, orgB, changeId, plan)).toEqual({ ok: false, error: "This change no longer exists." });
    expect(await getChangePlan(db, orgB, changeId)).toBeNull();
    expect(await changePlanInputs(db, orgB, changeId)).toBeNull();
    expect(await saveChangePlan(db, orgA, changeId, { items: [{ stage: "x", title: "y" }] })).toMatchObject({ ok: false });

    expect(await saveChangePlan(db, orgA, changeId, plan, "ai")).toEqual({ ok: true });
    expect(await getChangePlan(db, orgA, changeId)).toMatchObject({ saved: true, plan });
    expect(await getSavedChangePlan(db, orgB, changeId)).toBeNull();
    expect(await resetChangePlan(db, orgB, changeId)).toBe(false);
    expect(await resetChangePlan(db, orgA, changeId)).toBe(true);
    expect((await getChangePlan(db, orgA, changeId))?.saved).toBe(false);
  });
});
