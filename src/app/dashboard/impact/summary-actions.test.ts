import { beforeEach, describe, expect, it, vi } from "vitest";
import * as summary from "@/lib/data/impact-summary";
import { DB, expectRedirect, ID, signIn, signOut } from "@/test/actions";
import { draftImpactSummaryAction } from "./summary-actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/impact-summary", () => ({ draftImpactSummary: vi.fn() }));

const draft = vi.mocked(summary.draftImpactSummary);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("draftImpactSummaryAction", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(draftImpactSummaryAction({ period: "12", changeId: null, group: null }), "/sign-in");
    expect(draft).not.toHaveBeenCalled();
  });

  it("summarizes the chosen figures in the practitioner's organization, dropping a bad change id", async () => {
    draft.mockResolvedValue({ ok: true, source: "ai", paragraphs: ["Up."] });
    expect(await draftImpactSummaryAction({ period: "all", changeId: ID, group: "Sales" })).toEqual({ paragraphs: ["Up."], source: "ai", notice: undefined });
    expect(draft).toHaveBeenCalledWith(DB, "org-a", { from: null, changeId: ID, group: "Sales" });
    await draftImpactSummaryAction({ period: "12", changeId: "x", group: "" });
    expect(draft).toHaveBeenLastCalledWith(DB, "org-a", expect.objectContaining({ changeId: null, group: null, from: expect.any(Date) }));
    draft.mockResolvedValue({ ok: false, reason: "nothing" });
    expect(await draftImpactSummaryAction({ period: "12", changeId: null, group: null })).toEqual({ error: "There's no change to summarize for this choice yet." });
  });
});
