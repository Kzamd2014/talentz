import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as reruns from "@/lib/data/reruns";
import { DB, expectRedirect, ID, OTHER_ID, signIn, signOut } from "@/test/actions";
import { rerunAction } from "./rerun-actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/reruns", () => ({ createRerun: vi.fn() }));

const createRerun = vi.mocked(reruns.createRerun);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("rerun action", () => {
  it("needs a signed-in practitioner and touches nothing otherwise", async () => {
    signOut();
    await expectRedirect(rerunAction(ID), "/sign-in");
    expect(createRerun).not.toHaveBeenCalled();
  });

  it("copies the organization's assessment into a new round and opens its questions", async () => {
    createRerun.mockResolvedValue({ ok: true, id: OTHER_ID, kind: "survey" });
    await expectRedirect(rerunAction(ID), `/dashboard/assessments/${OTHER_ID}/questions`);
    expect(createRerun).toHaveBeenCalledWith(DB, "org-a", ID);
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "assessment_rerun", { assessmentId: ID });
  });

  it("sends a 360 round to its raters, carried over from the last round", async () => {
    createRerun.mockResolvedValue({ ok: true, id: OTHER_ID, kind: "feedback_360" });
    await expectRedirect(rerunAction(ID), `/dashboard/assessments/${OTHER_ID}/people`);
  });

  it("explains refusals and ignores bad ids", async () => {
    createRerun.mockResolvedValue({ ok: false, reason: "draft" });
    expect(await rerunAction(ID)).toEqual({ error: "Open this assessment before running it again." });
    createRerun.mockResolvedValue({ ok: false, reason: "not-found" });
    expect(await rerunAction(ID)).toEqual({ error: "This assessment wasn't found." });
    createRerun.mockClear();
    expect(await rerunAction("x")).toEqual({ error: "This assessment wasn't found." });
    expect(createRerun).not.toHaveBeenCalled();
  });
});
