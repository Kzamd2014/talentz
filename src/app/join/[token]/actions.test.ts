import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as colleagues from "@/lib/data/colleagues";
import { DB, expectRedirect, sessionMock } from "@/test/actions";
import { acceptInviteAction } from "./actions";

const auth = vi.hoisted(() => ({ api: { signInMagicLink: vi.fn() } }));
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/headers", async () => (await import("@/test/actions")).headersMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/auth/config", () => ({ getAuth: () => auth }));
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/colleagues", () => ({ acceptColleagueInvite: vi.fn() }));

const accept = vi.mocked(colleagues.acceptColleagueInvite);

beforeEach(() => {
  vi.clearAllMocks();
  sessionMock.getSignedInUser.mockResolvedValue(null);
});

describe("joining an organization from a colleague invite", () => {
  it("joins, then emails a sign-in link to the invited address only", async () => {
    accept.mockResolvedValue({ ok: true, email: "sam@org-a.test", orgId: "org-a", userId: "user-s", role: "practitioner" });
    await expectRedirect(acceptInviteAction("tok"), "/sign-in/check-email");
    expect(accept).toHaveBeenCalledWith(DB, "tok");
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, { orgId: "org-a", userId: "user-s", email: "sam@org-a.test" }, "colleague_joined");
    expect(auth.api.signInMagicLink).toHaveBeenCalledWith(
      expect.objectContaining({ body: expect.objectContaining({ email: "sam@org-a.test", callbackURL: "/dashboard" }) }),
    );
  });

  it("goes straight to the dashboard when already signed in as the invited address", async () => {
    accept.mockResolvedValue({ ok: true, email: "sam@org-a.test", orgId: "org-a", userId: "user-s", role: "practitioner" });
    sessionMock.getSignedInUser.mockResolvedValue({ id: "u", email: "sam@org-a.test", orgId: "org-a", orgName: "Org A" });
    await expectRedirect(acceptInviteAction("tok"), "/dashboard");
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });

  it("sends a new manager to the manager view, not the dashboard", async () => {
    accept.mockResolvedValue({ ok: true, email: "max@org-a.test", orgId: "org-a", userId: "user-m", role: "manager" });
    await expectRedirect(acceptInviteAction("tok"), "/sign-in/check-email");
    expect(auth.api.signInMagicLink).toHaveBeenCalledWith(
      expect.objectContaining({ body: expect.objectContaining({ email: "max@org-a.test", callbackURL: "/manager" }) }),
    );
    sessionMock.getSignedInUser.mockResolvedValue({ id: "u", email: "max@org-a.test", orgId: "org-a", orgName: "Org A" });
    await expectRedirect(acceptInviteAction("tok"), "/manager");
  });

  it("explains links that can't be used, plainly", async () => {
    accept.mockResolvedValue({ ok: false, reason: "other-org" });
    expect((await acceptInviteAction("tok")).error).toMatch(/already belongs to another organization/);
    accept.mockResolvedValue({ ok: false, reason: "expired" });
    expect((await acceptInviteAction("tok")).error).toMatch(/expired/);
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });
});
