import { beforeEach, describe, expect, it, vi } from "vitest";
import * as stakeholders from "@/lib/data/stakeholders";
import { DB, expectRedirect, form, ID, mockedFns, OTHER_ID, signIn, signOut } from "@/test/actions";
import { createStakeholderAction, deleteStakeholderAction, updateStakeholderAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/data/pseudonyms", () => ({ isPseudonymous: vi.fn(async () => false) }));
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/stakeholders", () => ({
  createStakeholder: vi.fn(),
  updateStakeholder: vi.fn(),
  deleteStakeholder: vi.fn(),
}));

const m = vi.mocked(stakeholders);
const details = () => form({ name: " Head of  Sales ", group: "Sales", notes: "", influence: "5", support: "2", action: "", actionOwner: "", orgId: "org-b" });
const parsed = { name: "Head of Sales", group: "Sales", notes: null, influence: 5, support: 2, action: null, actionOwner: null };
const map = `/dashboard/changes/${ID}/stakeholders`;

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("stakeholder actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    for (const call of [
      createStakeholderAction(ID, {}, details()),
      updateStakeholderAction(ID, OTHER_ID, {}, details()),
      deleteStakeholderAction(ID, OTHER_ID),
    ]) {
      await expectRedirect(call, "/sign-in");
    }
    for (const fn of mockedFns(stakeholders)) expect(fn).not.toHaveBeenCalled();
  });

  it("add to the practitioner's own organization, and keep typed values when refused", async () => {
    m.createStakeholder.mockResolvedValue(OTHER_ID);
    expect(await createStakeholderAction(ID, { saved: 2 }, details())).toEqual({ saved: 3, message: "Head of Sales was added to the map." });
    expect(m.createStakeholder).toHaveBeenCalledWith(DB, "org-a", ID, parsed);

    const refused = await createStakeholderAction(ID, {}, form({ name: "", notes: "Keep this", influence: "9", support: "3" }));
    expect(refused).toMatchObject({
      fieldErrors: { name: "Give a name or role.", influence: "Choose how much influence they have." },
      values: { notes: "Keep this", support: "3" },
    });
    m.createStakeholder.mockResolvedValue(null);
    expect((await createStakeholderAction(ID, {}, details())).errors).toEqual(["This change no longer exists."]);
    expect(m.createStakeholder).toHaveBeenCalledTimes(2);
  });

  it("edit and delete only within the organization", async () => {
    m.updateStakeholder.mockResolvedValue(true);
    await expectRedirect(updateStakeholderAction(ID, OTHER_ID, {}, details()), `${map}?done=saved`);
    expect(m.updateStakeholder).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID, parsed);
    m.updateStakeholder.mockResolvedValue(false);
    expect((await updateStakeholderAction(ID, OTHER_ID, {}, details())).errors).toEqual(["This stakeholder no longer exists."]);

    m.deleteStakeholder.mockResolvedValue(true);
    await expectRedirect(deleteStakeholderAction(ID, OTHER_ID), `${map}?done=removed`);
    expect(m.deleteStakeholder).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID);
    m.deleteStakeholder.mockResolvedValue(false);
    expect(await deleteStakeholderAction(ID, OTHER_ID)).toEqual({ error: "This stakeholder no longer exists." });
  });

  it("refuse bad ids without touching anything", async () => {
    expect((await createStakeholderAction("x", {}, details())).errors).toBeTruthy();
    expect((await updateStakeholderAction(ID, "x", {}, details())).errors).toBeTruthy();
    expect((await deleteStakeholderAction("x", OTHER_ID)).error).toBeTruthy();
    for (const fn of mockedFns(stakeholders)) expect(fn).not.toHaveBeenCalled();
  });
});
