import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as demo from "@/lib/demo";
import * as shares from "@/lib/data/shares";
import { DB, expectRedirect, ID, OTHER_ID, signIn, signOut } from "@/test/actions";
import { createShareAction, turnOffShareAction } from "./share-actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/demo", () => ({ isDemo: vi.fn(() => false) }));
vi.mock("@/lib/data/shares", async (original) => ({
  ...(await original<typeof shares>()),
  createShare: vi.fn(),
  turnOffShare: vi.fn(),
}));

const createShare = vi.mocked(shares.createShare);
const turnOffShare = vi.mocked(shares.turnOffShare);
const form = (label: string, days: string) => {
  const f = new FormData();
  f.set("label", label);
  f.set("days", days);
  return f;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(demo.isDemo).mockReturnValue(false);
  signIn();
});

describe("share link actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    await expectRedirect(createShareAction(ID, {}, form("Board", "30")), "/sign-in");
    await expectRedirect(turnOffShareAction(ID, OTHER_ID), "/sign-in");
    expect(createShare).not.toHaveBeenCalled();
    expect(turnOffShare).not.toHaveBeenCalled();
  });

  it("makes a link in the practitioner's organization and shows it once", async () => {
    const token = "t".repeat(43);
    createShare.mockResolvedValue({ ok: true, id: OTHER_ID, token, expiresAt: new Date("2027-01-12T00:00:00Z") });
    const state = await createShareAction(ID, {}, form("Board", "30"));
    expect(createShare).toHaveBeenCalledWith(DB, "org-a", expect.any(String), ID, { label: "Board", days: 30 });
    expect(state).toMatchObject({ label: "Board", expiresAt: "2027-01-12T00:00:00.000Z", made: 1 });
    expect(state.url).toMatch(new RegExp(`/r/${token}$`));
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "report_shared", { assessmentId: ID });
  });

  it("explains refusals, ignores bad ids and is off in the demo", async () => {
    createShare.mockResolvedValue({ ok: false, reason: "draft" });
    expect(await createShareAction(ID, {}, form("Board", "30"))).toEqual({ error: "Open the assessment before sharing its report." });
    createShare.mockResolvedValue({ ok: false, reason: "label" });
    expect(await createShareAction(ID, {}, form(" ", "30"))).toEqual({ labelError: "Say who the link is for, in up to 80 characters." });
    createShare.mockClear();
    expect(await createShareAction("x", {}, form("Board", "30"))).toEqual({ error: "This assessment no longer exists." });
    vi.mocked(demo.isDemo).mockReturnValue(true);
    expect(await createShareAction(ID, {}, form("Board", "30"))).toEqual({ error: "Share links are off in the demo." });
    expect(createShare).not.toHaveBeenCalled();
  });

  it("turns a link off in the practitioner's organization only", async () => {
    turnOffShare.mockResolvedValue(true);
    expect(await turnOffShareAction(ID, OTHER_ID)).toEqual({ ok: true });
    expect(turnOffShare).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID);
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.anything(), "report_share_turned_off", { assessmentId: ID });
    turnOffShare.mockClear();
    expect(await turnOffShareAction(ID, "x")).toEqual({ ok: false });
    expect(turnOffShare).not.toHaveBeenCalled();
  });
});
