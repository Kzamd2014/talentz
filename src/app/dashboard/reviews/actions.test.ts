import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as reviews from "@/lib/data/talent-reviews";
import { DB, expectRedirect, form, ID, OTHER_ID, signIn, signOut } from "@/test/actions";
import { acceptProposalAction, addJoinersAction, closeReviewAction, createReviewAction, savePlacementAction } from "./actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/talent-reviews", async (original) => ({
  ...(await original<typeof import("@/lib/data/talent-reviews")>()),
  reviewName: vi.fn(async () => "Mid-year"),
  createReview: vi.fn(),
  savePlacement: vi.fn(),
  acceptProposal: vi.fn(),
  addJoiners: vi.fn(),
  closeReview: vi.fn(),
}));

const m = vi.mocked(reviews);

function newReview(fields: Record<string, string>, teams: string[]) {
  const f = form(fields);
  for (const t of teams) f.append("teams", t);
  return f;
}

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("createReviewAction", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(createReviewAction({}, newReview({ name: "R", reviewOn: "2026-12-01" }, [ID])), "/sign-in");
    expect(m.createReview).not.toHaveBeenCalled();
  });

  it("asks for a name, a date and teams", async () => {
    expect(await createReviewAction({}, form({}))).toEqual({ fieldErrors: { name: expect.any(String), reviewOn: expect.any(String), teams: expect.any(String) } });
    expect(m.createReview).not.toHaveBeenCalled();
  });

  it("opens in the practitioner's organization and goes to placing people", async () => {
    m.createReview.mockResolvedValue({ ok: true, id: ID });
    await expectRedirect(createReviewAction({}, newReview({ name: " Mid-year ", reviewOn: "2026-12-01", from: OTHER_ID, orgId: "org-b" }, [OTHER_ID])), `/dashboard/reviews/${ID}`);
    expect(m.createReview).toHaveBeenCalledWith(DB, "org-a", { name: "Mid-year", reviewOn: "2026-12-01", teamIds: [OTHER_ID], fromReviewId: OTHER_ID });
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "talent_review_opened", { text: "Mid-year" });
    m.createReview.mockResolvedValue({ ok: false, reason: "from" });
    expect(await createReviewAction({}, newReview({ name: "R", reviewOn: "2026-12-01", from: OTHER_ID }, [OTHER_ID]))).toEqual({ fieldErrors: { from: expect.any(String) } });
  });
});

describe("placement actions", () => {
  it("need a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(savePlacementAction(ID, OTHER_ID, {}, form({ performance: "high" })), "/sign-in");
    await expectRedirect(acceptProposalAction(ID, OTHER_ID), "/sign-in");
    await expectRedirect(addJoinersAction(ID), "/sign-in");
    await expectRedirect(closeReviewAction(ID), "/sign-in");
    expect(m.savePlacement).not.toHaveBeenCalled();
    expect(m.acceptProposal).not.toHaveBeenCalled();
    expect(m.addJoiners).not.toHaveBeenCalled();
    expect(m.closeReview).not.toHaveBeenCalled();
  });

  it("save a placement with only known levels", async () => {
    m.savePlacement.mockResolvedValue("ok");
    expect(await savePlacementAction(ID, OTHER_ID, {}, form({ performance: "high", potential: "huge", note: "Led launch" }))).toEqual({ message: "Saved." });
    expect(m.savePlacement).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID, { performance: "high", potential: null, note: "Led launch" });
    // The activity record names the review, never the person.
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "talent_placement_changed", { text: "Mid-year" });
    m.savePlacement.mockResolvedValue("closed");
    expect(await savePlacementAction(ID, OTHER_ID, {}, form({}))).toEqual({ error: expect.stringMatching(/closed/) });
    expect(await savePlacementAction("x", OTHER_ID, {}, form({}))).toEqual({ error: expect.any(String) });
  });

  it("accept a proposal, add joiners and close in the practitioner's organization", async () => {
    m.acceptProposal.mockResolvedValue("ok");
    expect(await acceptProposalAction(ID, OTHER_ID)).toBeUndefined();
    expect(m.acceptProposal).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID);
    m.addJoiners.mockResolvedValue({ state: "ok", added: 2 });
    expect(await addJoinersAction(ID)).toEqual({ message: "Added 2 people." });
    m.addJoiners.mockResolvedValue({ state: "ok", added: 0 });
    expect(await addJoinersAction(ID)).toEqual({ message: expect.stringMatching(/already/) });
    m.closeReview.mockResolvedValue("ok");
    expect(await closeReviewAction(ID)).toBeUndefined();
    expect(m.closeReview).toHaveBeenCalledWith(DB, "org-a", ID);
    m.closeReview.mockResolvedValue("not-found");
    expect(await closeReviewAction(ID)).toEqual({ error: expect.any(String) });
  });
});
