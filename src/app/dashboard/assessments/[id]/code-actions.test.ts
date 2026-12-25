import { beforeEach, describe, expect, it, vi } from "vitest";
import * as codes from "@/lib/data/access-codes";
import * as activity from "@/lib/data/activity";
import { DB, expectRedirect, form, ID, signIn, signOut } from "@/test/actions";
import { addCodesAction, replaceCodesAction, withdrawCodesAction } from "./code-actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/access-codes", () => ({ addCodes: vi.fn(), replaceUnusedCodes: vi.fn(), withdrawUnusedCodes: vi.fn(), MAX_CODES: 2000, MAX_CODES_AT_ONCE: 200 }));
vi.mock("@/lib/data/translations", () => ({
  getSurveyLanguages: vi.fn(async () => ({
    name: "Warehouse pulse",
    language: "en",
    translations: [
      { language: "es", ready: true },
      { language: "fr", ready: false },
    ],
  })),
}));
vi.mock("@/lib/invites/code-sheet", () => ({
  codeSheet: vi.fn(async (survey: { name: string; languages: string[] }, codes: { code: string; group: string | null }[]) => ({
    surveyName: survey.name,
    language: survey.languages[0],
    languages: survey.languages,
    entry: "talentz.test/code",
    cards: codes.map((c) => ({ ...c, qr: "<svg/>" })),
  })),
}));

const add = vi.mocked(codes.addCodes);
const withdraw = vi.mocked(codes.withdrawUnusedCodes);
const replace = vi.mocked(codes.replaceUnusedCodes);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("access code actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    await expectRedirect(addCodesAction(ID, {}, form({ count: "5" })), "/sign-in");
    await expectRedirect(withdrawCodesAction(ID), "/sign-in");
    await expectRedirect(replaceCodesAction(ID), "/sign-in");
    expect(replace).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
    expect(withdraw).not.toHaveBeenCalled();
  });

  it("refuse ids that aren't uuids", async () => {
    expect(await addCodesAction("x", {}, form({ count: "5" }))).toEqual({ error: "This assessment no longer exists." });
    expect(await withdrawCodesAction("x")).toEqual({ error: "This assessment no longer exists." });
    expect(add).not.toHaveBeenCalled();
  });

  it("make codes in the practitioner's organization, show them once as cards and record it without them", async () => {
    add.mockResolvedValue({ ok: true, codes: ["K7MQ2-XR4TB"] });
    expect(await addCodesAction(ID, {}, form({ count: "1", group: "Night" }))).toEqual({
      // Only languages people can choose go on the card.
      sheet: { surveyName: "Warehouse pulse", language: "en", languages: ["en", "es"], entry: "talentz.test/code", cards: [{ code: "K7MQ2-XR4TB", group: "Night", qr: "<svg/>" }] },
    });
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

  it("make a new sheet for a lost one, in the practitioner's organization", async () => {
    replace.mockResolvedValue({ ok: true, codes: [{ code: "K7MQ2-XR4TB", group: null }] });
    const result = await replaceCodesAction(ID);
    expect(result.sheet?.cards.map((c) => c.code)).toEqual(["K7MQ2-XR4TB"]);
    expect(replace).toHaveBeenCalledWith(DB, "org-a", ID);
    replace.mockResolvedValue({ ok: false, reason: "none" });
    expect(await replaceCodesAction(ID)).toEqual({ error: "There are no unused codes to replace." });
    expect(await replaceCodesAction("x")).toEqual({ error: "This assessment no longer exists." });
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
