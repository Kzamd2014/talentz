// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setOngoing } from "@/lib/data/ongoing";
import { DB, ID, PRACTITIONER, signIn, signOut } from "@/test/actions";
import { setOngoingAction } from "./ongoing-actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/ongoing", () => ({ setOngoing: vi.fn() }));

const set = vi.mocked(setOngoing);

describe("choosing how a survey runs", () => {
  beforeEach(() => {
    signIn();
    set.mockReset().mockResolvedValue("ok");
  });

  it("needs sign-in", async () => {
    signOut();
    await expect(setOngoingAction(ID, true)).rejects.toThrow("/sign-in");
    expect(set).not.toHaveBeenCalled();
  });

  it("saves in the practitioner's own organization", async () => {
    expect(await setOngoingAction(ID, true)).toEqual({});
    expect(set).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID, true);
  });

  it("refuses a bad id without reading anything, and says why a survey can't change", async () => {
    expect((await setOngoingAction("nope", true)).error).toBeTruthy();
    expect(set).not.toHaveBeenCalled();
    set.mockResolvedValue("not-draft");
    expect((await setOngoingAction(ID, true)).error).toMatch(/before the survey opens/);
    set.mockResolvedValue("has-codes");
    expect((await setOngoingAction(ID, true)).error).toMatch(/access codes/);
  });
});
