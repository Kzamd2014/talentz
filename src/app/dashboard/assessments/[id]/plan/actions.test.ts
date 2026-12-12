import { beforeEach, describe, expect, it, vi } from "vitest";
import * as ai from "@/lib/data/ai";
import * as plan from "@/lib/data/plan";
import { DB, expectRedirect, ID, signIn, signOut } from "@/test/actions";
import { draftAiPlanAction, resetPlanAction, savePlanAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/plan", () => ({ savePlan: vi.fn(), resetPlan: vi.fn() }));
vi.mock("@/lib/data/ai", () => ({ draftAiPlan: vi.fn() }));

const savePlan = vi.mocked(plan.savePlan);
const resetPlan = vi.mocked(plan.resetPlan);
const draftAiPlan = vi.mocked(ai.draftAiPlan);
const items = [{ title: "Agree priorities" }];

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("action plan actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    await expectRedirect(savePlanAction(ID, { items }), "/sign-in");
    await expectRedirect(resetPlanAction(ID), "/sign-in");
    await expectRedirect(draftAiPlanAction(ID), "/sign-in");
    for (const fn of [savePlan, resetPlan, draftAiPlan]) expect(fn).not.toHaveBeenCalled();
  });

  it("save, reset and draft only in the practitioner's organization", async () => {
    savePlan.mockResolvedValue({ ok: true });
    resetPlan.mockResolvedValue(true);
    draftAiPlan.mockResolvedValue({ ok: true, plan: { items } });
    expect(await savePlanAction(ID, { items })).toEqual({ ok: true });
    expect(savePlan).toHaveBeenCalledWith(DB, "org-a", ID, { items }, "template");
    await savePlanAction(ID, { items }, true);
    expect(savePlan).toHaveBeenLastCalledWith(DB, "org-a", ID, { items }, "ai");
    expect(await resetPlanAction(ID)).toEqual({ ok: true });
    expect(resetPlan).toHaveBeenCalledWith(DB, "org-a", ID);
    expect(await draftAiPlanAction(ID)).toEqual({ items });
    expect(draftAiPlan).toHaveBeenCalledWith(DB, "org-a", ID);
  });

  it("pass on errors and refuse bad ids", async () => {
    savePlan.mockResolvedValue({ ok: false, error: "Add at least one action." });
    expect(await savePlanAction(ID, { items: [] })).toEqual({ error: "Add at least one action." });
    resetPlan.mockResolvedValue(false);
    expect(await resetPlanAction(ID)).toEqual({ error: "This assessment wasn't found." });
    draftAiPlan.mockResolvedValue({ ok: false, error: "Add an AI provider in Settings first." });
    expect(await draftAiPlanAction(ID)).toEqual({ error: "Add an AI provider in Settings first." });
    vi.clearAllMocks();
    for (const call of [savePlanAction("x", { items }), resetPlanAction("x"), draftAiPlanAction("x")]) {
      expect(await call).toEqual({ error: "This assessment wasn't found." });
    }
    for (const fn of [savePlan, resetPlan, draftAiPlan]) expect(fn).not.toHaveBeenCalled();
  });
});
