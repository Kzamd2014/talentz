import { beforeEach, expect, it, vi } from "vitest";
import { requireManager } from "@/lib/auth/session";
import * as data from "@/lib/data/team-changes";
import { DB, expectRedirect, ID, navigationMock } from "@/test/actions";
import * as team from "@/lib/data/team-actions";
import { removeTeamActionAction, setManagerActionStatusAction, setTeamActionStatusAction } from "./actions";

vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", () => ({
  requireManager: vi.fn(async () => ({ userId: "manager-1", email: "m@x.test", orgId: "org-a", orgName: "Org A" })),
}));
vi.mock("@/lib/data/team-actions", () => ({ setTeamActionStatus: vi.fn(), removeTeamAction: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/data/team-changes", () => ({ setManagerActionStatus: vi.fn() }));

const set = vi.mocked(data.setManagerActionStatus);
beforeEach(() => set.mockReset());

it("passes the manager's own organization and user id", async () => {
  set.mockResolvedValue(true);
  expect(await setManagerActionStatusAction(ID, "a0", "done")).toEqual({ ok: true });
  expect(set).toHaveBeenCalledWith(DB, "org-a", "manager-1", ID, "a0", "done");
  set.mockResolvedValue(false);
  expect((await setManagerActionStatusAction(ID, "a0", "done")).error).toMatch(/no longer yours/);
});

it("stops anyone who isn't a manager, and odd input", async () => {
  expect((await setManagerActionStatusAction("x", "a0", "done")).error).toBeTruthy();
  expect((await setManagerActionStatusAction(ID, "a0", "late")).error).toBeTruthy();
  vi.mocked(requireManager).mockImplementationOnce(async () => navigationMock.redirect("/sign-in"));
  await expectRedirect(setManagerActionStatusAction(ID, "a0", "done"), "/sign-in");
  expect(set).not.toHaveBeenCalled();
});

it("sets the status of an action agreed with a team, for that manager only", async () => {
  const setTeam = vi.mocked(team.setTeamActionStatus);
  setTeam.mockResolvedValue(true);
  expect(await setTeamActionStatusAction(ID, "done")).toEqual({ ok: true });
  expect(setTeam).toHaveBeenCalledWith(DB, "org-a", "manager-1", ID, "done");
  setTeam.mockReset().mockResolvedValue(false);
  expect((await setTeamActionStatusAction(ID, "done")).error).toMatch(/no longer yours/);
  setTeam.mockReset();
  expect((await setTeamActionStatusAction("x", "done")).error).toBeTruthy();
  expect((await setTeamActionStatusAction(ID, "late")).error).toBeTruthy();
  vi.mocked(requireManager).mockImplementationOnce(async () => navigationMock.redirect("/sign-in"));
  await expectRedirect(setTeamActionStatusAction(ID, "done"), "/sign-in");
  expect(setTeam).not.toHaveBeenCalled();
});

it("removes an action agreed with a team, for that manager only", async () => {
  const remove = vi.mocked(team.removeTeamAction);
  remove.mockResolvedValue(true);
  expect(await removeTeamActionAction(ID)).toEqual({});
  expect(remove).toHaveBeenCalledWith(DB, "org-a", "manager-1", ID);
  remove.mockReset();
  expect((await removeTeamActionAction("x")).error).toBeTruthy();
  vi.mocked(requireManager).mockImplementationOnce(async () => navigationMock.redirect("/sign-in"));
  await expectRedirect(removeTeamActionAction(ID), "/sign-in");
  expect(remove).not.toHaveBeenCalled();
});
