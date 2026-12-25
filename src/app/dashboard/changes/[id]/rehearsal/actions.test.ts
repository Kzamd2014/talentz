import { beforeEach, describe, expect, it, vi } from "vitest";
import * as data from "@/lib/data/rehearsal";
import type { Rehearsal } from "@/lib/rehearsal/concerns";
import { DB, expectRedirect, ID, signIn, signOut } from "@/test/actions";
import { rehearseAction } from "./actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/rehearsal", () => ({ rehearse: vi.fn() }));

const rehearse = vi.mocked(data.rehearse);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("rehearseAction", () => {
  it("needs a signed-in practitioner and a real id", async () => {
    signOut();
    await expectRedirect(rehearseAction(ID, "draft"), "/sign-in");
    signIn();
    expect((await rehearseAction("x", "draft")).error).toBeTruthy();
    expect(rehearse).not.toHaveBeenCalled();
  });

  it("works within the practitioner's organization and passes errors on", async () => {
    const rehearsal = { source: "built-in" } as Rehearsal;
    rehearse.mockResolvedValue({ ok: true, rehearsal });
    expect(await rehearseAction(ID, "draft")).toEqual({ rehearsal });
    expect(rehearse).toHaveBeenCalledWith(DB, "org-a", ID, "draft");
    rehearse.mockResolvedValue({ ok: false, error: "Paste it" });
    expect(await rehearseAction(ID, "")).toEqual({ error: "Paste it" });
  });
});
