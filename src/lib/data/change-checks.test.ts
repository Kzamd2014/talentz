/** Sponsor and risk checks against a real Postgres (skipped without DATABASE_URL; always runs in CI). */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { change, changeCheck, changePlan, organization } from "@/db/schema";
import type { AiClient } from "@/lib/ai/provider";
import { MAX_CHANGE_ITEMS } from "@/lib/changes/plan";
import { type Answer, type CheckAnswers, type CheckKind, questionsIn } from "@/lib/checks/questions";
import { checkGaps } from "@/lib/checks/result";
import { readChecks, riskFacts, saveCheck } from "./change-checks";
import { createImpact } from "./change-impacts";
import { addGapsToPlan, draftAiChangePlan, getChangePlan, getSavedChangePlan, saveChangePlan } from "./change-plan";
import { getChangeReport, setReportShowsMap } from "./change-report";
import { createChange } from "./changes";
import { listPlanActions, setActionStatus } from "./plan-actions";
import { createStakeholder } from "./stakeholders";
import { planTasks } from "./task-files";

const hasDb = Boolean(process.env.DATABASE_URL);
const details = { description: null, startDate: "2026-12-01", goLiveDate: "2027-03-01" };
const all = (kind: CheckKind, answer: Answer, over: CheckAnswers = {}): CheckAnswers => ({
  ...Object.fromEntries(questionsIn(kind).map((q) => [q.key, answer])),
  ...over,
});

describe.skipIf(!hasDb)("sponsor and risk checks (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  const newChange = (name = "New rota") => createChange(db, orgA, { ...details, name });

  beforeAll(async () => {
    [{ id: orgA }, { id: orgB }] = await db.insert(organization).values([{ name: "Checks A" }, { name: "Checks B" }]).returning({ id: organization.id });
  });
  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  it("keeps the last answers from an earlier day, and only corrects them on the same day", async () => {
    const id = await newChange();
    expect(await saveCheck(db, orgA, id, "risk", all("risk", 2), "2026-12-01")).toBe(true);
    expect(await saveCheck(db, orgA, id, "risk", all("risk", 1), "2026-12-01")).toBe(true);
    expect((await readChecks(db, orgA, id)).risk).toEqual({ answers: all("risk", 1), checkedOn: "2026-12-01", previous: null });
    await saveCheck(db, orgA, id, "risk", all("risk", 0), "2026-12-20");
    await saveCheck(db, orgA, id, "risk", all("risk", "unsure"), "2026-12-20");
    expect(await readChecks(db, orgA, id)).toEqual({
      risk: { answers: all("risk", "unsure"), checkedOn: "2026-12-20", previous: { on: "2026-12-01", answers: all("risk", 1) } },
    });
  });

  it("two first saves at once keep one row", async () => {
    const id = await newChange();
    expect(await Promise.all([1, 2].map((a) => saveCheck(db, orgA, id, "sponsor", all("sponsor", a as Answer))))).toEqual([true, true]);
    expect(await db.select().from(changeCheck).where(eq(changeCheck.changeId, id))).toHaveLength(1);
  });

  it("belongs to one organization and goes with the change", async () => {
    const id = await newChange();
    await saveCheck(db, orgA, id, "sponsor", all("sponsor", 2));
    expect(await saveCheck(db, orgB, id, "sponsor", all("sponsor", 0))).toBe(false);
    expect(await readChecks(db, orgB, id)).toEqual({});
    expect(await addGapsToPlan(db, orgB, id, ["check-sponsor-present"])).toMatchObject({ result: "missing" });
    expect(await riskFacts(db, orgB, id)).toEqual({ affected: null, overlaps: [] });
    await db.delete(change).where(eq(change.id, id));
    expect(await db.select().from(changeCheck).where(eq(changeCheck.changeId, id))).toEqual([]);
  });

  it("adds chosen gaps to a saved plan once, leaving everything else as it was", async () => {
    const id = await newChange();
    await saveCheck(db, orgA, id, "sponsor", all("sponsor", 0, { present: 2 }));
    await saveCheck(db, orgA, id, "risk", all("risk", 0, { busy: 1 }));
    // Saved before actions had ids, so they get one from their place.
    await db.insert(changePlan).values({
      changeId: id,
      generatedBy: "ai",
      content: { items: [{ stage: "prepare", title: "Meet early", owner: "Kim" }, { stage: "launch", title: "Go live" }, { stage: "sustain", title: "Look back" }] },
    });
    expect(await setActionStatus(db, orgA, "change-plan", id, "a1", "in_progress")).toBe(true);

    const wanted = ["check-sponsor-present", "check-risk-busy", "check-risk-reach", "made-up"];
    // Twice at once: the second finds them there.
    const both = await Promise.all([addGapsToPlan(db, orgA, id, wanted), addGapsToPlan(db, orgA, id, wanted)]);
    expect(both.map((r) => r.added).sort()).toEqual([0, 2]);
    expect(both.every((r) => r.result === "saved" && !r.drafted)).toBe(true);

    const saved = (await getSavedChangePlan(db, orgA, id))!;
    expect(saved.content.items.map((i) => [i.id, i.stage])).toEqual([
      ["a0", "prepare"],
      ["check-sponsor-present", "prepare"],
      ["a1", "launch"],
      ["check-risk-busy", "launch"],
      ["a2", "sustain"],
    ]);
    expect(saved.content.items[0]).toMatchObject({ title: "Meet early", owner: "Kim" });
    expect(saved.progress).toMatchObject({ a1: { status: "in_progress" } });
    const [row] = await db.select({ by: changePlan.generatedBy }).from(changePlan).where(eq(changePlan.changeId, id));
    expect(row.by).toBe("ai");
  });

  it("keeps actions about the sponsor from leaders and task files, and marks them on the Actions page", async () => {
    const id = await newChange("Quiet leader");
    await saveCheck(db, orgA, id, "sponsor", all("sponsor", 0, { decides: 2 }));
    await saveCheck(db, orgA, id, "risk", all("risk", 0, { pace: 2 }));
    await saveChangePlan(db, orgA, id, { items: [] });
    await addGapsToPlan(db, orgA, id, ["check-sponsor-decides", "check-risk-pace"]);
    const report = JSON.stringify(await getChangeReport(db, orgA, id));
    expect(report).toContain("Check the go-live date");
    expect(report).not.toMatch(/sponsor/i);
    expect(JSON.stringify((await planTasks(db, orgA, "change-plan", id))!.tasks)).not.toMatch(/with the sponsor/i);
    // With the map in the report, only its title goes: no detail.
    await setReportShowsMap(db, orgA, id, true);
    const mapped = (await getChangeReport(db, orgA, id))!.plan!.content.items;
    expect(mapped.find((i) => i.title.includes("sponsor"))).toEqual({ stage: "prepare", title: "Agree with the sponsor how decisions get made" });
    const actions = (await listPlanActions(db, orgA)).filter((a) => a.source.id === id);
    expect(actions.map((a) => [a.id, a.aboutStakeholder]).sort()).toEqual([
      ["check-risk-pace", false],
      ["check-sponsor-decides", true],
    ]);
  });

  it("with no saved plan, saves the draft with only the chosen gaps, in codes where names are hidden", async () => {
    await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, orgA));
    try {
      const id = await newChange();
      await createStakeholder(db, orgA, id, { name: "Quillon Zebedee", group: null, notes: null, influence: 5, support: 1, action: null, actionOwner: null });
      await saveCheck(db, orgA, id, "risk", all("risk", 2));
      // The unsaved draft already suggests the clearest gaps.
      expect((await getChangePlan(db, orgA, id))!.plan.items.filter((i) => i.id?.startsWith("check-"))).toHaveLength(3);
      expect(await addGapsToPlan(db, orgA, id, ["check-risk-trust"])).toEqual({ result: "saved", added: 1, drafted: true });
      const [row] = await db.select().from(changePlan).where(eq(changePlan.changeId, id));
      expect(row.content.items.filter((i) => i.id?.startsWith("check-")).map((i) => i.id)).toEqual(["check-risk-trust"]);
      expect(row.content.items.length).toBeGreaterThan(2);
      expect(row.content.savedWithCodes).toBe(true);
      expect(JSON.stringify(row.content)).not.toContain("Quillon");
    } finally {
      await db.update(organization).set({ pseudonymous: false }).where(eq(organization.id, orgA));
    }
  });

  it("still shows codes for a plan saved with names before they were hidden", async () => {
    const id = await newChange();
    await createStakeholder(db, orgA, id, { name: "Quillon Zebedee", group: null, notes: null, influence: 5, support: 1, action: null, actionOwner: null });
    await saveCheck(db, orgA, id, "risk", all("risk", 2));
    await saveChangePlan(db, orgA, id, { items: [{ stage: "prepare", title: "Win support from Quillon Zebedee" }] });
    await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, orgA));
    try {
      expect(await addGapsToPlan(db, orgA, id, ["check-risk-pace"])).toMatchObject({ added: 1 });
      const shown = JSON.stringify(await getSavedChangePlan(db, orgA, id));
      expect(shown).toContain("check-risk-pace");
      expect(shown).not.toContain("Quillon");
    } finally {
      await db.update(organization).set({ pseudonymous: false }).where(eq(organization.id, orgA));
    }
  });

  it("sends an AI provider nothing from the checks", async () => {
    const id = await newChange();
    for (const kind of ["sponsor", "risk"] as const) await saveCheck(db, orgA, id, kind, all(kind, 2));
    const completeJson = vi.fn<AiClient["completeJson"]>(async () => JSON.stringify({ items: [{ stage: "prepare", title: "Meet early" }] }));
    expect((await draftAiChangePlan(db, orgA, id, { completeJson })).ok).toBe(true);
    const sent = JSON.stringify(completeJson.mock.calls);
    for (const g of checkGaps({ sponsor: all("sponsor", 2), risk: all("risk", 2) })) for (const text of [g.id, g.label, g.action.title]) expect(sent).not.toContain(text);
  });

  it("adds nothing when the plan would be too long", async () => {
    const id = await newChange();
    await saveCheck(db, orgA, id, "risk", all("risk", 2));
    await saveChangePlan(db, orgA, id, { items: Array.from({ length: MAX_CHANGE_ITEMS - 1 }, (_, n) => ({ stage: "prepare", title: `Step ${n}` })) });
    expect(await addGapsToPlan(db, orgA, id, ["check-risk-pace", "check-risk-busy"])).toMatchObject({ result: "full", added: 0 });
    expect((await getSavedChangePlan(db, orgA, id))!.content.items).toHaveLength(MAX_CHANGE_ITEMS - 1);
    expect(await addGapsToPlan(db, orgA, id, ["check-risk-pace"])).toMatchObject({ result: "saved", added: 1 });
  });

  it("points out affected groups and overlapping changes for the risk check", async () => {
    const [first, second] = [await createChange(db, orgB, { ...details, name: "First" }), await createChange(db, orgB, { ...details, name: "Second" })];
    const now = new Date("2027-01-10T12:00:00Z");
    expect(await riskFacts(db, orgB, first, now)).toEqual({ affected: null, overlaps: [] });
    const impact = { people: null, before: null, after: null };
    await createImpact(db, orgB, first, { ...impact, group: "Warehouse", sizes: { tasks: 3 } });
    await createImpact(db, orgB, second, { ...impact, group: "warehouse", sizes: { tools: 1 } });
    expect(await riskFacts(db, orgB, first, now)).toEqual({ affected: { groups: 1, biggest: "Large" }, overlaps: [{ id: second, name: "Second", groups: ["warehouse"] }] });
  });
});
