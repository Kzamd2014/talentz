import { beforeEach, describe, expect, it, vi } from "vitest";
import * as feedback from "@/lib/data/feedback";
import { DB, expectRedirect, form, ID, OTHER_ID, signIn, signOut } from "@/test/actions";
import { start360Action } from "./actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/feedback", () => ({ start360: vi.fn() }));

const m = vi.mocked(feedback);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("start360Action", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(start360Action({}, form({ person: ID, template: OTHER_ID })), "/sign-in");
    expect(m.start360).not.toHaveBeenCalled();
  });

  it("asks for a person and a set", async () => {
    expect(await start360Action({}, form({}))).toEqual({ fieldErrors: { person: expect.any(String), template: expect.any(String) } });
    expect(m.start360).not.toHaveBeenCalled();
  });

  it("starts the 360 in the practitioner's organization and goes to raters", async () => {
    m.start360.mockResolvedValue({ ok: true, id: ID });
    await expectRedirect(start360Action({}, form({ person: ID, template: OTHER_ID, orgId: "org-b" })), `/dashboard/assessments/${ID}/people`);
    expect(m.start360).toHaveBeenCalledWith(DB, "org-a", { personId: ID, templateId: OTHER_ID });
    m.start360.mockResolvedValue({ ok: false, reason: "no-person" });
    expect(await start360Action({}, form({ person: ID, template: OTHER_ID }))).toEqual({ fieldErrors: { person: expect.stringMatching(/no longer/) } });
  });
});
