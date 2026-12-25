/**
 * Suggested actions against a real Postgres (skipped without DATABASE_URL;
 * always runs in CI): the bundled list with no AI key, what the AI is sent,
 * and the fall-back when it fails or is slow.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { devGoal, organization } from "@/db/schema";
import type { AiClient } from "@/lib/ai/provider";
import { SUGGESTED_ACTIONS } from "@/lib/dev-plans/suggested-actions";
import { addGoal, addPractitionerNote, createPlan, getPlan, setPlanStatus } from "./dev-plans";
import { addPerson } from "./people";
import { mayName, suggestActions } from "./suggestions";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("mayName", () => {
  it.each([
    ["李明", "李明会认真倾听", true],
    ["王小明", "小明会认真倾听", true],
    ["Kim Weber", "Kims Team weiß, was zählt", true],
    ["José Ruiz", "Jose escucha", true],
    ["Jose Ruiz", "Jose\u0301 escucha", true],
    ["كريم حسن", "يستمع الفريق لكريم", true],
    ["Al Moss", "Also shares what they know", true],
    ["Al Moss", "Calls out good work", false],
    ["Kim Weber", "{name} listens to the team", false],
  ])("%s in %s: %s", (name, text, expected) => expect(mayName(name, "x@y.test")(text)).toBe(expected));
});

describe.skipIf(!hasDb)("suggested actions (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  let planId = "";
  let goalId = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Suggest A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Suggest B" }).returning();
    const p = await addPerson(db, orgA, { name: "Wren Okafor", email: "wren.okafor@suggest-a.test", jobTitle: "Shift supervisor", teamId: null });
    if (!p.ok) throw new Error("person");
    planId = (await createPlan(db, orgA, p.id, { title: "Growth", reviewOn: null }))!;
    await addGoal(db, orgA, planId, { competency: "Developing people", currentLevel: 2, targetLevel: 4, why: "Private reason about Wren" });
    goalId = (await getPlan(db, orgA, planId))!.goals[0].id;
    await db.update(devGoal).set({ selfLevel: 3 }).where(eq(devGoal.id, goalId));
    await addPractitionerNote(db, orgA, planId, "Confidential check-in note");
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  it("uses the bundled list when no AI provider is set up", async () => {
    expect(await suggestActions(db, orgA, goalId)).toEqual({ ok: true, source: "list", actions: SUGGESTED_ACTIONS["Developing people"] });
  });

  it("sends the AI only the competency, levels and job title", async () => {
    const completeJson = vi.fn<AiClient["completeJson"]>(async () => JSON.stringify({ actions: [{ text: "Coach one person a week", kind: "on_the_job" }] }));
    const result = await suggestActions(db, orgA, goalId, { client: { completeJson } });
    expect(result).toEqual({ ok: true, source: "ai", actions: [{ text: "Coach one person a week", kind: "on_the_job" }] });
    const { system, prompt } = completeJson.mock.calls[0][0];
    expect(prompt).toContain("Competency: Developing people");
    expect(prompt).toContain("Level now: 2 of 5. Level to aim for: 4 of 5");
    expect(prompt).toContain("Job title: Shift supervisor");
    for (const secret of ["Wren", "Okafor", "suggest-a.test", "Private reason", "Confidential", "Growth", "Suggest A", "3 of 5"]) {
      expect(`${system}\n${prompt}`).not.toContain(secret);
    }
  });

  it("takes the person's name out of a typed competency or job title before the AI sees it", async () => {
    const p = await addPerson(db, orgA, { name: "Ines Kowalczyk", email: "ikowalczyk@suggest-a.test", jobTitle: "Assistant to Ines", teamId: null });
    if (!p.ok) throw new Error("person");
    const id = (await createPlan(db, orgA, p.id, { title: "Own", reviewOn: null }))!;
    await addGoal(db, orgA, id, { competency: "Kowalczyk's night-shift handovers", currentLevel: 1, targetLevel: 3, why: "" });
    const goal = (await getPlan(db, orgA, id))!.goals[0].id;
    const completeJson = vi.fn<AiClient["completeJson"]>(async () => JSON.stringify({ actions: [{ text: "Plan handovers", kind: "on_the_job" }] }));
    await suggestActions(db, orgA, goal, { client: { completeJson } });
    const { prompt } = completeJson.mock.calls[0][0];
    expect(prompt).toContain("Competency: [name]'s night-shift handovers");
    expect(prompt).toContain("Job title: Assistant to [name]");
    expect(prompt).not.toMatch(/ines|kowalczyk/i);
  });

  it("falls back to the bundled list when the AI fails or is slow", async () => {
    const failing = { completeJson: async () => Promise.reject(new Error("401")) };
    const failed = await suggestActions(db, orgA, goalId, { client: failing });
    expect(failed).toMatchObject({ ok: true, source: "list", actions: SUGGESTED_ACTIONS["Developing people"] });
    expect(failed.ok && failed.notice).toMatch(/couldn't suggest/);
    const slow = { completeJson: () => new Promise<string>(() => {}) };
    expect(await suggestActions(db, orgA, goalId, { client: slow, timeoutMs: 50 })).toMatchObject({ ok: true, source: "list" });
  });

  it("only works on an open plan in the organization", async () => {
    expect(await suggestActions(db, orgB, goalId)).toEqual({ ok: false, reason: "not-found" });
    await setPlanStatus(db, orgA, planId, "close");
    expect(await suggestActions(db, orgA, goalId)).toEqual({ ok: false, reason: "closed" });
    await setPlanStatus(db, orgA, planId, "reopen");
  });
});
