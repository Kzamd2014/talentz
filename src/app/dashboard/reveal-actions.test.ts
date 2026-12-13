import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as pseudonyms from "@/lib/data/pseudonyms";
import { DB, expectRedirect, PRACTITIONER, sessionMock, signIn, signOut } from "@/test/actions";
import { revealNameAction } from "./reveal-actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/pseudonyms", () => ({ revealName: vi.fn() }));

const reveal = vi.mocked(pseudonyms.revealName);
const ID = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("reveal a name", () => {
  it("needs a signed-in owner", async () => {
    signOut();
    await expectRedirect(revealNameAction("person", ID), "/sign-in");
    signIn();
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    expect(await revealNameAction("person", ID)).toEqual({ error: "Only an owner of your organization can do this." });
    expect(reveal).not.toHaveBeenCalled();
  });

  it("refuses an odd kind or id without reading anything", async () => {
    expect(await revealNameAction("invite" as "person", ID)).toEqual({ error: "Not found. Reload the page." });
    expect(await revealNameAction("person", "1 or 1=1")).toEqual({ error: "Not found. Reload the page." });
    expect(reveal).not.toHaveBeenCalled();
  });

  it("reveals in the owner's own organization and records the code, never the name", async () => {
    reveal.mockResolvedValue({ ok: true, code: "P-4821", name: "Kim Lee", email: "kim@org-a.test" });
    expect(await revealNameAction("person", ID)).toEqual({ name: "Kim Lee", email: "kim@org-a.test" });
    expect(reveal).toHaveBeenCalledWith(DB, "org-a", PRACTITIONER.userId, "person", ID);
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "name_revealed", { code: "P-4821" });

    vi.mocked(activity.recordActivity).mockClear();
    reveal.mockResolvedValue({ ok: false, reason: "not-found" });
    expect(await revealNameAction("stakeholder", ID)).toEqual({ error: "Not found. Reload the page." });
    expect(activity.recordActivity).not.toHaveBeenCalled();
  });
});
