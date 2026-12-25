import { beforeEach, expect, it, vi } from "vitest";
import { requireManager } from "@/lib/auth/session";
import * as data from "@/lib/data/team-actions";
import { DB, expectRedirect, ID, navigationMock } from "@/test/actions";
import { saveTeamActionAction } from "./actions";

vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({
  requireManager: vi.fn(async () => ({ userId: "manager-1", email: "m@x.test", orgId: "org-a", orgName: "Org A" })),
}));
vi.mock("@/lib/data/team-actions", async (original) => ({ ...(await original<typeof data>()), saveTeamAction: vi.fn() }));

const save = vi.mocked(data.saveTeamAction);
beforeEach(() => save.mockReset());
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

it("saves with the manager's own organization and user id", async () => {
  save.mockResolvedValue(true);
  expect((await saveTeamActionAction(ID, ID, {}, form({ title: "Share it", dueOn: "2027-02-01" }))).message).toMatch(/^Saved/);
  expect(save).toHaveBeenCalledWith(DB, "org-a", "manager-1", ID, ID, { title: "Share it", dueOn: "2027-02-01" });
});

it("stops anyone who isn't a manager, odd input and teams they can't see", async () => {
  expect((await saveTeamActionAction("x", ID, {}, form({ title: "A" }))).error).toBeTruthy();
  expect((await saveTeamActionAction(ID, ID, {}, form({ title: "" }))).fieldErrors?.title).toBeTruthy();
  vi.mocked(requireManager).mockImplementationOnce(async () => navigationMock.redirect("/sign-in"));
  await expectRedirect(saveTeamActionAction(ID, ID, {}, form({ title: "A" })), "/sign-in");
  expect(save).not.toHaveBeenCalled();
  save.mockResolvedValue(false);
  expect((await saveTeamActionAction(ID, ID, {}, form({ title: "A" }))).error).toMatch(/can't change/);
});
