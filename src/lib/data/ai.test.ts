/**
 * AI settings, themes and plan drafts against a real Postgres (skipped
 * without DATABASE_URL; always runs in CI). The AI is always a stand-in.
 */
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { aiThemes, answer, assessment, invite, item, organization, person, response, trainingProgram } from "@/db/schema";
import type { AiClient } from "@/lib/ai/provider";
import {
  AI_AFTER_DELETE,
  clearAiThemes,
  draftAiPlan,
  generateAiThemes,
  getAiSettingsView,
  getAiThemes,
  loadAiSettings,
  saveAiSettings,
} from "./ai";
import { createAssessment, listTemplates } from "./builder";
import { getPlan, savePlan } from "./plan";

const hasDb = Boolean(process.env.DATABASE_URL);

const stub = (answer: unknown) => {
  const completeJson = vi.fn<AiClient["completeJson"]>(async () => JSON.stringify(answer));
  return { client: { completeJson } satisfies AiClient, completeJson };
};
const failing = () => {
  const completeJson = vi.fn(async (): Promise<string> => Promise.reject(new Error("503 overloaded")));
  return { client: { completeJson } satisfies AiClient, completeJson };
};

describe.skipIf(!hasDb)("AI features (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "AI A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "AI B" }).returning();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function pulseWith(responses: number) {
    const pulse = (await listTemplates(db, orgA)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgA, pulse.id, "AI test"))!;
    await db.insert(invite).values({ assessmentId: id, email: "priya.shah@acme.test", tokenHash: crypto.randomUUID() });
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    for (let n = 0; n < responses; n++) {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag: n < 2 ? "Small" : null, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values(
        items.map((i) =>
          i.type === "rating"
            ? { responseId: r.id, itemId: i.id, rating: 3, dontKnow: false, comment: null }
            : { responseId: r.id, itemId: i.id, rating: null, dontKnow: false, comment: `Priya says the workload is heavy ${n}` },
        ),
      );
    }
    return id;
  }

  it("stores the key encrypted and never returns it", async () => {
    expect(await getAiSettingsView(db, orgA)).toEqual({ provider: null, baseUrl: null, model: null, hasKey: false });
    expect(await saveAiSettings(db, orgA, { provider: "anthropic", apiKey: "sk-ant-secret-123" })).toEqual({ ok: true });
    const [row] = await db.select().from(organization).where(eq(organization.id, orgA));
    expect(row.aiKeyEncrypted).toBeTruthy();
    expect(row.aiKeyEncrypted).not.toContain("sk-ant-secret-123");
    const view = await getAiSettingsView(db, orgA);
    expect(view).toEqual({ provider: "anthropic", baseUrl: null, model: null, hasKey: true });
    expect(JSON.stringify(view)).not.toContain("secret");
    expect((await loadAiSettings(db, orgA))?.apiKey).toBe("sk-ant-secret-123");

    // A blank key keeps the saved one; changing provider needs a new key.
    expect(await saveAiSettings(db, orgA, { provider: "anthropic", model: "claude-sonnet-5-5" })).toEqual({ ok: true });
    expect((await loadAiSettings(db, orgA))?.apiKey).toBe("sk-ant-secret-123");
    expect(await saveAiSettings(db, orgA, { provider: "openai-compatible", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" }))
      .toMatchObject({ ok: false });
    expect(await saveAiSettings(db, orgA, { provider: "gemini" })).toMatchObject({ ok: false });

    // Gemini needs only a key; its address is fixed and never stored.
    expect(await saveAiSettings(db, orgA, { provider: "gemini", apiKey: "AIza-gem-key", baseUrl: "https://evil.example" })).toEqual({ ok: true });
    expect(await getAiSettingsView(db, orgA)).toEqual({ provider: "gemini", baseUrl: null, model: null, hasKey: true });
    expect((await loadAiSettings(db, orgA))?.apiKey).toBe("AIza-gem-key");

    // Turning AI off removes the key.
    expect(await saveAiSettings(db, orgA, { provider: "none" })).toEqual({ ok: true });
    const [off] = await db.select().from(organization).where(eq(organization.id, orgA));
    expect(off.aiKeyEncrypted).toBeNull();
    expect(await loadAiSettings(db, orgA)).toBeNull();
  });

  it("needs AI to be set up, and works normally without it", async () => {
    const id = await pulseWith(5);
    expect(await generateAiThemes(db, orgA, id)).toEqual({ ok: false, error: "Add an AI provider in Settings first." });
    expect(await draftAiPlan(db, orgA, id)).toEqual({ ok: false, error: "Add an AI provider in Settings first." });
    expect((await getPlan(db, orgA, id)).state).toBe("ready");
  });

  it("never calls the AI under the floor or for another organization", async () => {
    const id = await pulseWith(4);
    const ai = stub({ themes: [] });
    expect(await generateAiThemes(db, orgA, id, ai.client)).toMatchObject({ ok: false });
    expect(await draftAiPlan(db, orgA, id, ai.client)).toMatchObject({ ok: false });
    const other = await pulseWith(5);
    expect(await generateAiThemes(db, orgB, other, ai.client)).toEqual({ ok: false, error: "This assessment wasn't found." });
    expect(ai.completeJson).not.toHaveBeenCalled();
  });

  it("writes themes from overall comments with names removed, and saves them until responses change", async () => {
    const id = await pulseWith(5);
    const ai = stub({ themes: [{ name: "Workload", summary: "Workload is heavy.", commentIds: [1, 2, 3, 4, 5], quoteIds: [1] }] });
    expect(await generateAiThemes(db, orgA, id, ai.client)).toEqual({ ok: true });
    const prompt = ai.completeJson.mock.calls[0][0].prompt;
    expect(prompt).not.toMatch(/priya/i);
    expect(prompt).not.toContain("Small");
    const themes = await getAiThemes(db, orgA, id, 5);
    expect(themes).toEqual([{ name: "Workload", summary: "Workload is heavy.", count: 5, quotes: ["Priya says the workload is heavy 0"] }]);
    expect(await getAiThemes(db, orgA, id, 6)).toBeNull();
    expect(await getAiThemes(db, orgB, id, 5)).toBeNull();
    expect(await clearAiThemes(db, orgA, id)).toBe(true);
    expect(await db.select().from(aiThemes).where(eq(aiThemes.assessmentId, id))).toEqual([]);
  });

  it("takes out the names on the people list, however they are written", async () => {
    const id = await pulseWith(5);
    await db.insert(person).values({ orgId: orgA, name: "王伟", email: "wang.wei@acme.test", code: "P-WW01" });
    await db.update(answer).set({ comment: "我觉得王伟不听" }).where(and(isNotNull(answer.comment), inArray(answer.responseId, db.select({ id: response.id }).from(response).where(eq(response.assessmentId, id)))));
    const ai = stub({ themes: [{ name: "Listening", summary: "People want to be heard.", commentIds: [1], quoteIds: [1] }] });
    expect(await generateAiThemes(db, orgA, id, ai.client)).toEqual({ ok: true });
    const { prompt } = ai.completeJson.mock.calls[0][0];
    expect(prompt).toContain("我觉得[name]不听");
    expect(prompt).not.toContain("王伟");
  });

  it("for a training program's managers, takes out the names of the people who took part too", async () => {
    const id = await pulseWith(5);
    await db.update(invite).set({ email: "a.manager@acme.test" }).where(eq(invite.assessmentId, id));
    const ai = stub({ themes: [{ name: "Workload", summary: "Workload is heavy.", commentIds: [1, 2, 3, 4, 5], quoteIds: [1] }] });
    const people = await pulseWith(0);
    await db.insert(trainingProgram).values({ orgId: orgA, name: "Basics", startsOn: "2027-01-01", endsOn: "2027-01-02", beforeId: people, managersId: id });
    expect(await generateAiThemes(db, orgA, id, ai.client)).toEqual({ ok: true });
    expect(ai.completeJson.mock.calls[0][0].prompt).not.toMatch(/priya/i);

    // Once their emails are deleted, their names can't be taken out.
    await db.update(assessment).set({ invitesDeletedAt: new Date() }).where(eq(assessment.id, people));
    expect(await generateAiThemes(db, orgA, id, ai.client)).toEqual({ ok: false, error: AI_AFTER_DELETE });
    expect(ai.completeJson).toHaveBeenCalledTimes(1);
  });

  it("falls back when the AI fails", async () => {
    const id = await pulseWith(5);
    expect(await generateAiThemes(db, orgA, id, failing().client)).toMatchObject({ ok: false });
    expect(await getAiThemes(db, orgA, id, 5)).toBeNull();
    const plan = await draftAiPlan(db, orgA, id, failing().client);
    expect(plan.ok).toBe(false);
    expect(!plan.ok && plan.plan?.items[0].title).toBe("Improve clarity");
  });

  it("drafts a plan from overall scores and records an AI start when saved", async () => {
    const id = await pulseWith(5);
    const ai = stub({ items: [{ title: "Agree team priorities", detail: "Clarity scored 3.00 against 4." }] });
    const result = await draftAiPlan(db, orgA, id, ai.client);
    expect(result).toEqual({ ok: true, plan: { items: [{ title: "Agree team priorities", detail: "Clarity scored 3.00 against 4." }] } });
    expect(ai.completeJson.mock.calls[0][0].prompt).not.toContain("Small");
    expect(await savePlan(db, orgA, id, result.plan, "ai")).toEqual({ ok: true });
  });
  it("produces no AI output at all below the floor", async () => {
    const id = await pulseWith(4);
    const ai = stub({ themes: [{ name: "Workload", summary: "Heavy.", commentIds: [1], quoteIds: [1] }], items: [{ title: "Do a thing" }] });
    const themes = await generateAiThemes(db, orgA, id, ai.client);
    const plan = await draftAiPlan(db, orgA, id, ai.client);
    expect(themes).toEqual({ ok: false, error: "Themes can be written once 5 people have answered." });
    // No draft plan, not even the fallback, and no figures in the message.
    expect(plan.ok).toBe(false);
    expect("plan" in plan && plan.plan).toBeFalsy();
    expect(JSON.stringify([themes, plan])).not.toMatch(/Priya|workload|\d\.\d/i);
    expect(ai.completeJson).not.toHaveBeenCalled();
    expect(await db.select().from(aiThemes).where(eq(aiThemes.assessmentId, id))).toEqual([]);

    // Even if themes were somehow saved for 4 responses, none are returned.
    await db.insert(aiThemes).values({ assessmentId: id, responses: 4, content: { themes: [{ name: "Leak", summary: "x", count: 4, quotes: ["Priya"] }] } });
    expect(await getAiThemes(db, orgA, id, 4)).toBeNull();
  });
});
