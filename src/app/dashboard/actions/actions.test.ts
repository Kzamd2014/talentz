import { beforeEach, expect, it, vi } from "vitest";
import * as data from "@/lib/data/plan-actions";
import { DB, expectRedirect, ID, signIn, signOut } from "@/test/actions";
import { removeTeamActionAsPractitioner } from "@/lib/data/team-actions";
import { removeAgreedActionAction, setActionStatusAction } from "./actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/plan-actions", async (original) => ({ ...(await original<typeof import("@/lib/data/plan-actions")>()), setActionStatus: vi.fn() }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/data/team-actions", () => ({ removeTeamActionAsPractitioner: vi.fn() }));

const set = vi.mocked(data.setActionStatus);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

it("needs a signed-in practitioner", async () => {
  signOut();
  await expectRedirect(setActionStatusAction("action-plan", ID, "a0", "done"), "/sign-in");
  expect(set).not.toHaveBeenCalled();
});

it("sets a status within the practitioner's organization", async () => {
  set.mockResolvedValue(true);
  expect(await setActionStatusAction("change-plan", ID, "a0", "done")).toEqual({ ok: true });
  expect(set).toHaveBeenCalledWith(DB, "org-a", "change-plan", ID, "a0", "done");
  expect(await setActionStatusAction("comms", ID, ID, "done")).toEqual({ ok: true });
  expect(set).toHaveBeenLastCalledWith(DB, "org-a", "comms", ID, ID, "done");
  set.mockResolvedValue(false);
  expect((await setActionStatusAction("change-plan", ID, "a0", "done")).error).toContain("no longer in its plan");
});

it("refuses odd input without touching anything", async () => {
  for (const args of [["dev-plan", ID, "a0", "done"], ["action-plan", "x", "a0", "done"], ["action-plan", ID, "a0", "late"], ["action-plan", ID, {}, "done"], ["team-action", ID, "a0", "done"]])
    expect((await setActionStatusAction(...(args as [string, string, string, string]))).error).toBeTruthy();
  expect(set).not.toHaveBeenCalled();
});

it("removes an agreed action within the practitioner's organization only", async () => {
  const remove = vi.mocked(removeTeamActionAsPractitioner);
  remove.mockResolvedValue(true);
  expect(await removeAgreedActionAction(ID)).toEqual({});
  expect(remove).toHaveBeenCalledWith(DB, "org-a", ID);
  remove.mockReset();
  expect((await removeAgreedActionAction("x")).error).toBeTruthy();
  signOut();
  await expectRedirect(removeAgreedActionAction(ID), "/sign-in");
  expect(remove).not.toHaveBeenCalled();
});
