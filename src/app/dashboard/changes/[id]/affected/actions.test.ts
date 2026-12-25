import { beforeEach, describe, expect, it, vi } from "vitest";
import * as impacts from "@/lib/data/change-impacts";
import { cacheMock, DB, expectRedirect, form, ID, mockedFns, OTHER_ID, signIn, signOut } from "@/test/actions";
import { createImpactAction, deleteImpactAction, updateImpactAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/change-impacts", () => ({ createImpact: vi.fn(), updateImpact: vi.fn(), deleteImpact: vi.fn() }));

const m = vi.mocked(impacts);
const details = () => form({ group: " Sales ", people: "40", tasks: "2", pay: "0", before: "", after: "", orgId: "org-b" });
const parsed = { group: "Sales", people: 40, sizes: { tasks: 2 }, before: null, after: null };
const page = `/dashboard/changes/${ID}/affected`;

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("affected group actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    for (const call of [createImpactAction(ID, {}, details()), updateImpactAction(ID, OTHER_ID, {}, details()), deleteImpactAction(ID, OTHER_ID)])
      await expectRedirect(call, "/sign-in");
    for (const fn of mockedFns(impacts)) expect(fn).not.toHaveBeenCalled();
  });

  it("add to the practitioner's own organization and refresh change load", async () => {
    m.createImpact.mockResolvedValue("saved");
    expect(await createImpactAction(ID, { saved: 1 }, details())).toEqual({ saved: 2, message: "Sales was added." });
    expect(m.createImpact).toHaveBeenCalledWith(DB, "org-a", ID, parsed);
    expect(cacheMock.revalidatePath).toHaveBeenCalledWith("/dashboard/changes/load");
  });

  it("keep what was typed when refused, or when the group is already there", async () => {
    const refused = await createImpactAction(ID, {}, form({ group: "", tasks: "3" }));
    expect(refused).toMatchObject({ fieldErrors: { group: "Name the group." }, values: { tasks: "3" } });
    expect(m.createImpact).not.toHaveBeenCalled();
    m.createImpact.mockResolvedValue("taken");
    expect(await createImpactAction(ID, {}, details())).toMatchObject({ fieldErrors: { group: expect.stringContaining("already recorded") }, values: { people: "40" } });
  });

  it("save and remove go back to the page, and say when the group is gone", async () => {
    m.updateImpact.mockResolvedValue("saved");
    await expectRedirect(updateImpactAction(ID, OTHER_ID, {}, details()), `${page}?done=saved`);
    expect(m.updateImpact).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID, parsed);
    m.updateImpact.mockResolvedValue("missing");
    expect(await updateImpactAction(ID, OTHER_ID, {}, details())).toMatchObject({ errors: ["This group is no longer recorded."] });
    m.deleteImpact.mockResolvedValue(true);
    await expectRedirect(deleteImpactAction(ID, OTHER_ID), `${page}?done=removed`);
    m.deleteImpact.mockResolvedValue(false);
    expect(await deleteImpactAction(ID, OTHER_ID)).toEqual({ error: "This group is no longer recorded." });
    expect(await deleteImpactAction("nope", OTHER_ID)).toEqual({ error: "This group is no longer recorded." });
  });
});
