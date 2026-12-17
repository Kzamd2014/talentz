import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as reviews from "@/lib/data/talent-reviews";
import { DB, form, ID, OTHER_ID } from "@/test/actions";
import { proposePlacementAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", () => ({
  requireManager: vi.fn(async () => ({ userId: "manager-1", email: "m@x.test", orgId: "org-a", orgName: "Org A" })),
}));
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/talent-reviews", async (original) => ({
  ...(await original<typeof import("@/lib/data/talent-reviews")>()),
  reviewName: vi.fn(async () => "Mid-year"),
  proposePlacement: vi.fn(),
}));

const m = vi.mocked(reviews);

beforeEach(() => vi.clearAllMocks());

describe("proposePlacementAction", () => {
  it("passes the manager's own organization and user id, with only known levels", async () => {
    m.proposePlacement.mockResolvedValue("ok");
    expect(await proposePlacementAction(ID, OTHER_ID, {}, form({ performance: "medium", potential: "x", note: "Steady", orgId: "org-b" }))).toEqual({
      message: "Proposal sent to your people team.",
    });
    expect(m.proposePlacement).toHaveBeenCalledWith(DB, "org-a", "manager-1", ID, OTHER_ID, { performance: "medium", potential: null, note: "Steady" });
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "talent_proposal_sent", { text: "Mid-year" });
  });

  it("explains people they can't see and closed reviews, and checks ids first", async () => {
    m.proposePlacement.mockResolvedValue("not-found");
    expect((await proposePlacementAction(ID, OTHER_ID, {}, form({}))).error).toMatch(/can see/);
    m.proposePlacement.mockResolvedValue("closed");
    expect((await proposePlacementAction(ID, OTHER_ID, {}, form({}))).error).toMatch(/closed/);
    m.proposePlacement.mockClear();
    expect((await proposePlacementAction("x", OTHER_ID, {}, form({}))).error).toMatch(/can see/);
    expect(m.proposePlacement).not.toHaveBeenCalled();
  });

  it("explains when the organization has turned proposals off, and records nothing", async () => {
    m.proposePlacement.mockResolvedValue("off");
    expect(await proposePlacementAction(ID, OTHER_ID, {}, form({ performance: "high", potential: "high" }))).toEqual({
      error: "Your people team has turned off proposals from managers.",
    });
    expect(activity.recordActivity).not.toHaveBeenCalled();
  });
});
