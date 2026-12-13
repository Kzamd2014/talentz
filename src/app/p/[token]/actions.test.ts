import { beforeEach, describe, expect, it, vi } from "vitest";
import * as page from "@/lib/data/plan-page";
import { DB, form, ID } from "@/test/actions";
import { acceptNoticeAction, addNoteAction, setActionDoneAction, setSelfLevelAction, setSharingAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/data/dev-plans", () => ({ NOTE_MAX: 2000 }));
vi.mock("@/lib/data/plan-page", () => ({
  acceptPlanNotice: vi.fn(),
  addPersonNote: vi.fn(),
  setActionDone: vi.fn(),
  setSelfLevel: vi.fn(),
  setSharing: vi.fn(),
}));

const m = vi.mocked(page);
const TOKEN = "k".repeat(43);

beforeEach(() => vi.clearAllMocks());

describe("the person's plan page actions", () => {
  it("pass the token on and explain a link that stopped working", async () => {
    m.acceptPlanNotice.mockResolvedValue("ok");
    expect(await acceptNoticeAction(TOKEN)).toEqual({ message: "" });
    expect(m.acceptPlanNotice).toHaveBeenCalledWith(DB, TOKEN);
    m.setSharing.mockResolvedValue("invalid");
    expect((await setSharingAction(TOKEN, true)).error).toMatch(/no longer works/);
    m.setSharing.mockResolvedValue("ok");
    expect(await setSharingAction(TOKEN, false)).toEqual({ message: "Your plan is no longer shared with your manager." });
    expect(m.setSharing).toHaveBeenLastCalledWith(DB, TOKEN, false);
  });

  it("check levels, ids and notes before touching anything", async () => {
    m.setSelfLevel.mockResolvedValue("ok");
    expect(await setSelfLevelAction(TOKEN, ID, {}, form({ selfLevel: "4" }))).toEqual({ message: "Your view, 4, was saved." });
    expect(m.setSelfLevel).toHaveBeenCalledWith(DB, TOKEN, ID, 4);
    expect(await setSelfLevelAction(TOKEN, ID, {}, form({ selfLevel: "" }))).toEqual({ message: "Your view was cleared." });
    expect((await setSelfLevelAction(TOKEN, ID, {}, form({ selfLevel: "9" }))).error).toMatch(/1 to 5/);
    expect((await setSelfLevelAction(TOKEN, "nope", {}, form({ selfLevel: "2" }))).error).toMatch(/changed/);
    expect(m.setSelfLevel).toHaveBeenCalledTimes(2);
    expect((await setActionDoneAction(TOKEN, "nope", true)).error).toMatch(/changed/);
    expect(m.setActionDone).not.toHaveBeenCalled();
    expect((await addNoteAction(TOKEN, {}, form({ text: " " }))).fieldErrors?.text).toBe("Write a note first.");
    expect(m.addPersonNote).not.toHaveBeenCalled();
    m.addPersonNote.mockResolvedValue("ok");
    expect(await addNoteAction(TOKEN, {}, form({ text: "Went well." }))).toEqual({ message: "Your note was added." });
  });
});
