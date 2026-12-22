import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as demo from "@/lib/demo";
import * as impactShare from "@/lib/data/impact-share";
import { DB, expectRedirect, ID, OTHER_ID, signIn, signOut } from "@/test/actions";
import { createImpactShareAction, turnOffImpactShareAction } from "./share-actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/demo", () => ({ isDemo: vi.fn(() => false) }));
vi.mock("@/lib/data/impact-share", async (original) => ({
  ...(await original<typeof impactShare>()),
  createImpactShare: vi.fn(),
  turnOffImpactShare: vi.fn(),
}));

const create = vi.mocked(impactShare.createImpactShare);
const turnOff = vi.mocked(impactShare.turnOffImpactShare);
const form = (label: string, days: string) => {
  const f = new FormData();
  f.set("label", label);
  f.set("days", days);
  return f;
};
const choice = { period: "12", changeId: ID, group: "Sales" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(demo.isDemo).mockReturnValue(false);
  signIn();
});

describe("impact link actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    await expectRedirect(createImpactShareAction(choice, {}, form("Board", "30")), "/sign-in");
    await expectRedirect(turnOffImpactShareAction(OTHER_ID), "/sign-in");
    expect(create).not.toHaveBeenCalled();
    expect(turnOff).not.toHaveBeenCalled();
  });

  it("makes a link in the practitioner's organization and shows it once", async () => {
    const token = "t".repeat(43);
    create.mockResolvedValue({ ok: true, id: OTHER_ID, token, expiresAt: new Date("2027-01-12T00:00:00Z") });
    const state = await createImpactShareAction(choice, {}, form(" Board ", "30"));
    expect(create).toHaveBeenCalledWith(DB, "org-a", expect.any(String), { label: " Board ", days: 30, period: "12", changeId: ID, group: "Sales" });
    expect(state).toMatchObject({ label: "Board", expiresAt: "2027-01-12T00:00:00.000Z", made: 1 });
    expect(state.url).toMatch(new RegExp(`/i/${token}$`));
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "impact_shared", { text: "Board" });
  });

  it("drops a bad change id, explains refusals and is off in the demo", async () => {
    create.mockResolvedValue({ ok: false, reason: "nothing" });
    expect(await createImpactShareAction({ period: "12", changeId: "x", group: "" }, {}, form("Board", "30"))).toEqual({
      error: "There's no change to show for this choice yet, so there's nothing to share.",
    });
    expect(create).toHaveBeenLastCalledWith(DB, "org-a", expect.any(String), expect.objectContaining({ changeId: null, group: null }));
    create.mockResolvedValue({ ok: false, reason: "label" });
    expect(await createImpactShareAction(choice, {}, form(" ", "30"))).toEqual({ labelError: "Say who the link is for, in up to 80 characters." });
    vi.mocked(demo.isDemo).mockReturnValue(true);
    create.mockClear();
    expect(await createImpactShareAction(choice, {}, form("Board", "30"))).toEqual({ error: "Share links are off in the demo." });
    expect(create).not.toHaveBeenCalled();
  });

  it("turns a link off only in the practitioner's organization", async () => {
    turnOff.mockResolvedValue({ ok: true, label: "Board" });
    expect(await turnOffImpactShareAction(OTHER_ID)).toEqual({ ok: true });
    expect(turnOff).toHaveBeenCalledWith(DB, "org-a", OTHER_ID);
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "impact_share_turned_off", { text: "Board" });
    turnOff.mockClear();
    expect(await turnOffImpactShareAction("x")).toEqual({ ok: false });
    expect(turnOff).not.toHaveBeenCalled();
  });
});
