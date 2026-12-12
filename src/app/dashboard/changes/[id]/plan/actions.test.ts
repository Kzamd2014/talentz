import { beforeEach, describe, expect, it, vi } from "vitest";
import * as plans from "@/lib/data/change-plan";
import { DB, expectRedirect, ID, mockedFns, signIn, signOut } from "@/test/actions";
import { draftAiChangePlanAction, resetChangePlanAction, saveChangePlanAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/change-plan", () => ({
  saveChangePlan: vi.fn(),
  resetChangePlan: vi.fn(),
  draftAiChangePlan: vi.fn(),
}));

const m = vi.mocked(plans);
const plan = { items: [{ stage: "launch", title: "Huddles" }] };

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("change plan actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    for (const call of [saveChangePlanAction(ID, plan), resetChangePlanAction(ID), draftAiChangePlanAction(ID)]) {
      await expectRedirect(call, "/sign-in");
    }
    for (const fn of mockedFns(plans)) expect(fn).not.toHaveBeenCalled();
  });

  it("save and reset within the practitioner's organization", async () => {
    m.saveChangePlan.mockResolvedValue({ ok: true });
    expect(await saveChangePlanAction(ID, plan, true)).toEqual({ ok: true });
    expect(m.saveChangePlan).toHaveBeenCalledWith(DB, "org-a", ID, plan, "ai");
    expect(await saveChangePlanAction(ID, plan, "yes" as unknown as boolean)).toEqual({ ok: true });
    expect(m.saveChangePlan).toHaveBeenLastCalledWith(DB, "org-a", ID, plan, "template");
    m.saveChangePlan.mockResolvedValue({ ok: false, error: "Action 1 needs a title." });
    expect(await saveChangePlanAction(ID, plan)).toEqual({ error: "Action 1 needs a title." });

    m.resetChangePlan.mockResolvedValue(true);
    expect(await resetChangePlanAction(ID)).toEqual({ ok: true });
    m.resetChangePlan.mockResolvedValue(false);
    expect(await resetChangePlanAction(ID)).toEqual({ error: "This change no longer exists." });
  });

  it("return the AI draft, or the template draft with the reason it failed", async () => {
    m.draftAiChangePlan.mockResolvedValue({ ok: true, plan: { items: [{ stage: "prepare", title: "Talk" }] } });
    expect(await draftAiChangePlanAction(ID)).toEqual({ items: [{ stage: "prepare", title: "Talk" }] });
    expect(m.draftAiChangePlan).toHaveBeenCalledWith(DB, "org-a", ID);
    m.draftAiChangePlan.mockResolvedValue({ ok: false, error: "Slow", plan: { items: [{ stage: "sustain", title: "Measure" }] } });
    expect(await draftAiChangePlanAction(ID)).toEqual({ error: "Slow", items: [{ stage: "sustain", title: "Measure" }] });
  });

  it("refuse bad ids without touching anything", async () => {
    expect((await saveChangePlanAction("x", plan)).error).toBeTruthy();
    expect((await resetChangePlanAction("x")).error).toBeTruthy();
    expect((await draftAiChangePlanAction("x")).error).toBeTruthy();
    for (const fn of mockedFns(plans)) expect(fn).not.toHaveBeenCalled();
  });
});
