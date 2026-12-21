import { beforeEach, describe, expect, it, vi } from "vitest";
import * as codes from "@/lib/data/access-codes";
import * as activity from "@/lib/data/activity";
import { DB, expectRedirect, form, ID, signIn, signOut } from "@/test/actions";
import { addCodesAction, withdrawCodesAction } from "./code-actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/access-codes", () => ({ addCodes: vi.fn(), withdrawUnusedCodes: vi.fn(), MAX_CODES: 2000, MAX_CODES_AT_ONCE: 200 }));

const add = vi.mocked(codes.addCodes);
const withdraw = vi.mocked(codes.withdrawUnusedCodes);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("access code actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    await expectRedirect(addCodesAction(ID, {}, form({ count: "5" })), "/sign-in");
    await expectRedirect(withdrawCodesAction(ID), "/sign-in");
    expect(add).not.toHaveBeenCalled();
    expect(withdraw).not.toHaveBeenCalled();
  });

  it("refuse ids that aren't uuids", async () => {
    expect(await addCodesAction("x", {}, form({ count: "5" }))).toEqual({ error: "This assessment no longer exists." });
    expect(await withdrawCodesAction("x")).toEqual({ error: "This assessment no longer exists." });
    expect(add).not.toHaveBeenCalled();
  });

  it("make codes in the practitioner's organization, show them once and record it without them", async () => {
    add.mockResolvedValue({ ok: true, codes: ["K7MQ2-XR4TB"] });
    expect(await addCodesAction(ID, {}, form({ count: "1", group: "Night" }))).toEqual({ codes: ["K7MQ2-XR4TB"] });
    expect(add).toHaveBeenCalledWith(DB, "org-a", ID, 1, "Night");
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.anything(), "access_codes_added", { assessmentId: ID });
    expect(JSON.stringify(vi.mocked(activity.recordActivity).mock.calls)).not.toContain("K7MQ2");
  });

  it("explain why codes weren't made", async () => {
    add.mockResolvedValue({ ok: false, reason: "feedback-360" });
    expect(await addCodesAction(ID, {}, form({ count: "5" }))).toEqual({ error: expect.stringMatching(/360/) });
    add.mockResolvedValue({ ok: false, reason: "bad-count" });
    expect(await addCodesAction(ID, {}, form({ count: "999" }))).toEqual({ error: "Choose between 1 and 200 codes." });
    expect(activity.recordActivity).not.toHaveBeenCalled();
  });

  it("withdraw unused codes and say how many", async () => {
    withdraw.mockResolvedValue(3);
    expect(await withdrawCodesAction(ID)).toEqual({ withdrawn: 3 });
    expect(withdraw).toHaveBeenCalledWith(DB, "org-a", ID);
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.anything(), "access_codes_withdrawn", { assessmentId: ID });
    withdraw.mockResolvedValue(null);
    expect(await withdrawCodesAction(ID)).toEqual({ error: "This assessment no longer exists." });
  });
});
