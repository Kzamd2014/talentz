import { beforeEach, describe, expect, it, vi } from "vitest";
import * as grid from "@/lib/data/talent-grid";
import { DB, expectRedirect, ID, OTHER_ID, PRACTITIONER, signIn, signOut } from "@/test/actions";
import { nextStepAction } from "./actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/talent-grid", () => ({ planForNextStep: vi.fn() }));

const m = vi.mocked(grid);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("nextStepAction", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(nextStepAction(ID, OTHER_ID), "/sign-in");
    expect(m.planForNextStep).not.toHaveBeenCalled();
  });

  it("refuses ids that aren't uuids", async () => {
    expect(await nextStepAction("nope", OTHER_ID)).toEqual({ error: "This person or review wasn't found." });
    expect(m.planForNextStep).not.toHaveBeenCalled();
  });

  it("goes to the plan, naming the review but not the box", async () => {
    m.planForNextStep.mockResolvedValueOnce({ ok: true, planId: OTHER_ID });
    await expectRedirect(nextStepAction(ID, OTHER_ID), `/dashboard/plans/${OTHER_ID}?review=${ID}#add-goal-heading`);
    expect(m.planForNextStep).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID, OTHER_ID);
  });

  it("explains a refusal", async () => {
    m.planForNextStep.mockResolvedValueOnce({ ok: false, reason: "not-placed" });
    expect(await nextStepAction(ID, OTHER_ID)).toEqual({ error: "Place them first." });
    m.planForNextStep.mockResolvedValueOnce({ ok: false, reason: "not-found" });
    expect(await nextStepAction(ID, OTHER_ID)).toEqual({ error: "This person or review wasn't found." });
  });
});
