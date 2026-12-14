import { beforeEach, describe, expect, it, vi } from "vitest";
import * as plans from "@/lib/data/manager-plans";
import { DB, form, ID, OTHER_ID } from "@/test/actions";
import { addManagerNoteAction, setManagerLevelAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/data/dev-plans", () => ({ NOTE_MAX: 2000 }));
vi.mock("@/lib/auth/session", () => ({
  requireManager: vi.fn(async () => ({ userId: "manager-1", email: "m@x.test", orgId: "org-a", orgName: "Org A" })),
}));
vi.mock("@/lib/data/manager-plans", () => ({ addManagerNote: vi.fn(), setManagerLevel: vi.fn() }));

const m = vi.mocked(plans);

beforeEach(() => vi.clearAllMocks());

describe("a manager's plan actions", () => {
  it("pass the manager's own organization and user id, and check levels and ids first", async () => {
    m.setManagerLevel.mockResolvedValue("ok");
    expect(await setManagerLevelAction(ID, OTHER_ID, {}, form({ managerLevel: "4" }))).toEqual({ message: "Your view, 4, was saved." });
    expect(m.setManagerLevel).toHaveBeenCalledWith(DB, "org-a", "manager-1", ID, OTHER_ID, 4);
    expect(await setManagerLevelAction(ID, OTHER_ID, {}, form({ managerLevel: "" }))).toEqual({ message: "Your view was cleared." });
    expect((await setManagerLevelAction(ID, OTHER_ID, {}, form({ managerLevel: "6" }))).error).toMatch(/1 to 5/);
    expect((await setManagerLevelAction("nope", OTHER_ID, {}, form({ managerLevel: "2" }))).error).toMatch(/no longer shared/);
    expect(m.setManagerLevel).toHaveBeenCalledTimes(2);
  });

  it("explain a plan that is no longer shared, and check notes", async () => {
    expect((await addManagerNoteAction(ID, {}, form({ text: "  " }))).fieldErrors?.text).toBe("Write a note first.");
    expect(m.addManagerNote).not.toHaveBeenCalled();
    m.addManagerNote.mockResolvedValue("not-found");
    expect((await addManagerNoteAction(ID, {}, form({ text: "Nice work" }))).error).toMatch(/no longer shared/);
    m.addManagerNote.mockResolvedValue("ok");
    expect(await addManagerNoteAction(ID, {}, form({ text: "Nice work" }))).toEqual({ message: "Your note was added." });
    expect(m.addManagerNote).toHaveBeenLastCalledWith(DB, "org-a", "manager-1", ID, "Nice work");
  });
});
