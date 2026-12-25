import { beforeEach, describe, expect, it, vi } from "vitest";
import * as demoData from "@/lib/data/demo";
import * as demo from "@/lib/demo";
import { DB, expectRedirect, sessionMock } from "@/test/actions";
import { startDemo } from "./actions";

const auth = vi.hoisted(() => ({ api: { signInAnonymous: vi.fn() } }));
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
// Runs right away instead of after the response.
vi.mock("next/server", () => ({ after: (fn: () => unknown) => fn() }));
vi.mock("next/headers", async () => (await import("@/test/actions")).headersMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/auth/config", () => ({ getAuth: () => auth }));
vi.mock("@/lib/demo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/demo")>()),
  isDemo: vi.fn(() => true),
}));
vi.mock("@/lib/data/demo", () => ({
  MAX_DEMOS_PER_DAY: 3,
  deleteOldDemos: vi.fn(async () => 0),
  recentDemoCount: vi.fn(async () => 0),
  setUpDemoOrg: vi.fn(),
}));

const isDemo = vi.mocked(demo.isDemo);
const setUp = vi.mocked(demoData.setUpDemoOrg);
const recent = vi.mocked(demoData.recentDemoCount);

beforeEach(() => {
  vi.clearAllMocks();
  isDemo.mockReturnValue(true);
  recent.mockResolvedValue(0);
  sessionMock.getSignedInUser.mockResolvedValue(null);
});

describe("demo action", () => {
  it("does nothing unless the site is in demo mode", async () => {
    isDemo.mockReturnValue(false);
    await expectRedirect(startDemo(), "/sign-in");
    expect(auth.api.signInAnonymous).not.toHaveBeenCalled();
    expect(setUp).not.toHaveBeenCalled();
  });

  it("signs a visitor in anonymously and sets up their own sample organization", async () => {
    auth.api.signInAnonymous.mockResolvedValue({ user: { id: "anon-1" } });
    await expectRedirect(startDemo(), "/dashboard");
    expect(demoData.deleteOldDemos).toHaveBeenCalledWith(DB);
    expect(setUp).toHaveBeenCalledWith(DB, "anon-1", "practitioner");
  });

  it("sets up the manager view when asked, and lands the visitor on it", async () => {
    auth.api.signInAnonymous.mockResolvedValue({ user: { id: "anon-2" } });
    await expectRedirect(startDemo("manager"), "/manager");
    expect(setUp).toHaveBeenCalledWith(DB, "anon-2", "manager");
    // Anything else counts as the practitioner view.
    auth.api.signInAnonymous.mockResolvedValue({ user: { id: "anon-3" } });
    await expectRedirect(startDemo("owner" as never), "/dashboard");
    expect(setUp).toHaveBeenLastCalledWith(DB, "anon-3", "practitioner");
  });

  it("reuses a signed-in visitor, and never gives a demo org to a real account", async () => {
    sessionMock.getSignedInUser.mockResolvedValue({ id: "anon-1", email: `x@${demo.DEMO_EMAIL_DOMAIN}`, orgId: "org-d", orgName: "Demo" });
    await expectRedirect(startDemo(), "/dashboard");
    expect(setUp).not.toHaveBeenCalled();
    // A visitor already in the manager view goes back to it.
    sessionMock.getSignedInUser.mockResolvedValue({ id: "anon-1", email: `x@${demo.DEMO_EMAIL_DOMAIN}`, orgId: "org-d", orgName: "Demo", role: "manager" });
    await expectRedirect(startDemo(), "/manager");

    sessionMock.getSignedInUser.mockResolvedValue({ id: "user-a", email: "pat@org-a.test", orgId: null, orgName: null });
    await expectRedirect(startDemo(), "/welcome");
    expect(setUp).not.toHaveBeenCalled();
    expect(auth.api.signInAnonymous).not.toHaveBeenCalled();
  });

  it("turns visitors away when the day's limit is reached", async () => {
    recent.mockResolvedValue(3);
    expect(await startDemo()).toEqual({ error: "The demo is very busy today. Please try again tomorrow." });
    expect(auth.api.signInAnonymous).not.toHaveBeenCalled();
  });
});
