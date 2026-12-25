import { beforeEach, describe, expect, it, vi } from "vitest";
import * as comms from "@/lib/data/change-comms";
import { DB, expectRedirect, form, ID, mockedFns, OTHER_ID, signIn, signOut } from "@/test/actions";
import { addSuggestedAction, createCommAction, deleteCommAction, saveCommBodyAction, setCommDoneAction, updateCommAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/change-comms", () => ({
  createComm: vi.fn(),
  addSuggestedComms: vi.fn(),
  updateComm: vi.fn(),
  saveCommBody: vi.fn(),
  setCommDone: vi.fn(),
  deleteComm: vi.fn(),
}));

const m = vi.mocked(comms);
const details = () => form({ kind: "message", audience: "Sales", title: "Why", sender: "", channel: "Email", onDate: "", body: "", orgId: "org-b" });
const parsed = { kind: "message", audience: "Sales", title: "Why", sender: null, channel: "Email", onDate: null, body: null };
const page = `/dashboard/changes/${ID}/comms`;
const GONE = { error: "This is no longer in the plan." };

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("messages and training actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    for (const call of [
      createCommAction(ID, {}, details()),
      addSuggestedAction(ID),
      updateCommAction(ID, OTHER_ID, {}, details()),
      setCommDoneAction(ID, OTHER_ID, true),
      saveCommBodyAction(ID, OTHER_ID, "x"),
      deleteCommAction(ID, OTHER_ID),
    ])
      await expectRedirect(call, "/sign-in");
    for (const fn of mockedFns(comms)) expect(fn).not.toHaveBeenCalled();
  });

  it("add to the practitioner's own organization, and keep what was typed when refused", async () => {
    m.createComm.mockResolvedValue("saved");
    expect(await createCommAction(ID, {}, details())).toEqual({ saved: 1, message: '"Why" was added.' });
    expect(m.createComm).toHaveBeenCalledWith(DB, "org-a", ID, parsed);
    expect(await createCommAction(ID, {}, form({ kind: "message", audience: "Sales" }))).toMatchObject({ fieldErrors: { title: expect.any(String) }, values: { audience: "Sales" } });
    m.createComm.mockResolvedValue("full");
    expect(await createCommAction(ID, {}, details())).toMatchObject({ errors: [expect.stringContaining("up to 100")], values: { title: "Why" } });
  });

  it("add suggestions and say how many", async () => {
    m.addSuggestedComms.mockResolvedValue({ result: "saved", added: 1 });
    expect((await addSuggestedAction(ID)).message).toContain("1 suggestion was added");
    m.addSuggestedComms.mockResolvedValue({ result: "saved", added: 0 });
    expect((await addSuggestedAction(ID)).message).toContain("already in the plan");
  });

  it("save, mark done, keep a rehearsed draft and remove", async () => {
    m.updateComm.mockResolvedValue(true);
    await expectRedirect(updateCommAction(ID, OTHER_ID, {}, details()), `${page}?done=saved`);
    m.setCommDone.mockResolvedValue(true);
    expect(await setCommDoneAction(ID, OTHER_ID, true)).toEqual({});
    expect(m.setCommDone).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID, true);
    m.saveCommBody.mockResolvedValue(true);
    expect(await saveCommBodyAction(ID, OTHER_ID, " Hello ")).toEqual({});
    expect(m.saveCommBody).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID, "Hello");
    expect((await saveCommBodyAction(ID, OTHER_ID, "x".repeat(6001))).error).toContain("6,000");
    m.deleteComm.mockResolvedValue(true);
    await expectRedirect(deleteCommAction(ID, OTHER_ID), `${page}?done=removed`);
  });

  it("say when it is gone", async () => {
    for (const fn of [m.updateComm, m.setCommDone, m.saveCommBody, m.deleteComm]) fn.mockResolvedValue(false);
    expect(await setCommDoneAction(ID, OTHER_ID, false)).toEqual(GONE);
    expect(await saveCommBodyAction(ID, OTHER_ID, "x")).toEqual(GONE);
    expect(await deleteCommAction(ID, OTHER_ID)).toEqual(GONE);
    expect(await deleteCommAction(ID, "nope")).toEqual(GONE);
    expect(await updateCommAction(ID, OTHER_ID, {}, details())).toMatchObject({ errors: [GONE.error] });
  });
});
