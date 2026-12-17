import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as calibration from "@/lib/data/calibration";
import { DB, expectRedirect, form, ID, OTHER_ID, PRACTITIONER, signIn, signOut } from "@/test/actions";
import { moveAction, saveSpreadGuideAction, setSharedViewAction } from "./actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/talent-reviews", async (original) => ({
  ...(await original<typeof import("@/lib/data/talent-reviews")>()),
  reviewName: vi.fn(async () => "Mid-year"),
}));
vi.mock("@/lib/data/calibration", async (original) => ({
  ...(await original<typeof import("@/lib/data/calibration")>()),
  moveInCalibration: vi.fn(async () => "ok"),
  setSharedView: vi.fn(async () => "ok"),
  saveSpreadGuide: vi.fn(async () => undefined),
}));

const m = vi.mocked(calibration);
const move = (fields: Record<string, string>) => moveAction(ID, OTHER_ID, {}, form(fields));

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("moveAction", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(move({ performance: "high", potential: "high", reason: "x" }), "/sign-in");
    expect(m.moveInCalibration).not.toHaveBeenCalled();
  });

  it("needs both levels and a reason", async () => {
    expect(await move({ performance: "high", potential: "", reason: "x" })).toEqual({ fieldErrors: { level: "Choose both performance and potential." } });
    expect(await move({ performance: "high", potential: "low", reason: "  " })).toEqual({ fieldErrors: { reason: "Give a one-line reason for the move." } });
    expect((await move({ performance: "high", potential: "low", reason: "x".repeat(201) })).fieldErrors?.reason).toMatch(/200/);
    expect(m.moveInCalibration).not.toHaveBeenCalled();
  });

  it("refuses ids that aren't uuids", async () => {
    expect(await moveAction("nope", OTHER_ID, {}, form({ performance: "high", potential: "high", reason: "x" }))).toEqual({
      error: "This person or review wasn't found.",
    });
    expect(m.moveInCalibration).not.toHaveBeenCalled();
  });

  it("moves in the practitioner's organization and records activity by review name", async () => {
    expect(await move({ performance: "high", potential: "low", reason: " Led the launch " })).toEqual({ message: "Moved and logged." });
    expect(m.moveInCalibration).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, PRACTITIONER, ID, OTHER_ID, {
      performance: "high",
      potential: "low",
      reason: "Led the launch",
    });
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, PRACTITIONER, "talent_placement_changed", { text: "Mid-year" });
  });

  it("explains each refusal and records nothing", async () => {
    m.moveInCalibration.mockResolvedValueOnce("closed");
    expect(await move({ performance: "high", potential: "low", reason: "x" })).toEqual({ error: "This review is closed, so it can't change." });
    m.moveInCalibration.mockResolvedValueOnce("unchanged");
    expect(await move({ performance: "high", potential: "low", reason: "x" })).toEqual({ error: "That's where they are already." });
    m.moveInCalibration.mockResolvedValueOnce("not-found");
    expect(await move({ performance: "high", potential: "low", reason: "x" })).toEqual({ error: "This person or review wasn't found." });
    expect(activity.recordActivity).not.toHaveBeenCalled();
  });
});

describe("setSharedViewAction", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(setSharedViewAction(ID, true), "/sign-in");
    expect(m.setSharedView).not.toHaveBeenCalled();
  });

  it("switches the view in the practitioner's organization", async () => {
    expect(await setSharedViewAction(ID, true)).toBeUndefined();
    expect(m.setSharedView).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID, true);
    m.setSharedView.mockResolvedValueOnce("closed");
    expect(await setSharedViewAction(ID, false)).toEqual({ error: "This review is closed." });
    expect(await setSharedViewAction("nope", true)).toEqual({ error: "This review wasn't found." });
  });
});

describe("saveSpreadGuideAction", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(saveSpreadGuideAction(ID, {}, form({ low: "20", medium: "60", high: "20" })), "/sign-in");
    expect(m.saveSpreadGuide).not.toHaveBeenCalled();
  });

  it("saves a guide that adds to 100, refuses one that doesn't, and clears", async () => {
    expect((await saveSpreadGuideAction(ID, {}, form({ low: "20", medium: "60", high: "20" }))).message).toMatch(/guide only/);
    expect(m.saveSpreadGuide).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, { low: 20, medium: 60, high: 20 });
    expect(await saveSpreadGuideAction(ID, {}, form({ low: "20", medium: "60", high: "30" }))).toEqual({
      error: "Enter three whole percentages that add up to 100.",
    });
    expect(await saveSpreadGuideAction(ID, {}, form({ clear: "1" }))).toEqual({ message: "Guide cleared." });
    expect(m.saveSpreadGuide).toHaveBeenLastCalledWith(DB, PRACTITIONER.orgId, null);
  });
});
