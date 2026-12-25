import { beforeEach, describe, expect, it, vi } from "vitest";
import * as pools from "@/lib/data/talent-pools";
import { DB, expectRedirect, form, ID, OTHER_ID, PRACTITIONER, signIn, signOut } from "@/test/actions";
import { addMemberAction, createPoolAction, deletePoolAction, removeMemberAction, updateMemberAction, updatePoolAction } from "./actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/talent-pools", () => ({
  createPool: vi.fn(async () => ({ ok: true, id: ID })),
  updatePool: vi.fn(async () => ({ ok: true, id: ID })),
  deletePool: vi.fn(async () => true),
  addMember: vi.fn(async () => "ok"),
  updateMember: vi.fn(async () => "ok"),
  removeMember: vi.fn(async () => ID),
}));

const m = vi.mocked(pools);
const POOL = { name: "Leads", purpose: "", aim: "2" };

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

it("every action needs a signed-in practitioner", async () => {
  signOut();
  await expectRedirect(createPoolAction({}, form(POOL)), "/sign-in");
  await expectRedirect(updatePoolAction(ID, {}, form(POOL)), "/sign-in");
  await expectRedirect(deletePoolAction(ID), "/sign-in");
  await expectRedirect(addMemberAction(ID, {}, form({ person: OTHER_ID, readiness: "ready_now" })), "/sign-in");
  await expectRedirect(updateMemberAction(ID, OTHER_ID, {}, form({ readiness: "ready_now" })), "/sign-in");
  await expectRedirect(removeMemberAction(OTHER_ID), "/sign-in");
  for (const fn of Object.values(m)) expect(fn).not.toHaveBeenCalled();
});

describe("pool actions", () => {
  it("check the fields", async () => {
    expect((await createPoolAction({}, form({ ...POOL, name: " " }))).fieldErrors?.name).toMatch(/name/);
    expect((await createPoolAction({}, form({ ...POOL, purpose: "x".repeat(501) }))).fieldErrors?.purpose).toBeTruthy();
    for (const aim of ["", "0", "-1", "1.5", "100", "two"]) expect((await createPoolAction({}, form({ ...POOL, aim }))).fieldErrors?.aim).toMatch(/1 to 99/);
    expect(m.createPool).not.toHaveBeenCalled();
  });

  it("add, save and delete in the practitioner's organization", async () => {
    await expectRedirect(createPoolAction({}, form(POOL)), `/dashboard/succession/pools/${ID}`);
    expect(m.createPool).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, { name: "Leads", purpose: "", readyAim: 2 });
    expect(await updatePoolAction(ID, {}, form(POOL))).toEqual({ message: "Pool saved." });
    expect(m.updatePool).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID, { name: "Leads", purpose: "", readyAim: 2 });
    expect(await updatePoolAction("nope", {}, form(POOL))).toEqual({ error: "This pool no longer exists." });
    m.updatePool.mockResolvedValueOnce({ ok: false, reason: "not-found" });
    expect(await updatePoolAction(ID, {}, form(POOL))).toEqual({ error: "This pool no longer exists." });
    await expectRedirect(deletePoolAction(ID), "/dashboard/succession/pools");
    expect(m.deletePool).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID);
    m.deletePool.mockResolvedValueOnce(false);
    expect(await deletePoolAction(ID)).toEqual({ error: "This pool no longer exists." });
  });
});

describe("member actions", () => {
  it("add, change and remove, and explain refusals", async () => {
    expect((await addMemberAction(ID, {}, form({ person: "", readiness: "ready_now" }))).fieldErrors?.person).toBeTruthy();
    expect((await addMemberAction(ID, {}, form({ person: OTHER_ID, readiness: "soon" }))).fieldErrors?.readiness).toBeTruthy();
    expect(m.addMember).not.toHaveBeenCalled();
    expect(await addMemberAction(ID, {}, form({ person: OTHER_ID, readiness: "ready_now", note: "n" }))).toEqual({ message: "Added to the pool." });
    expect(m.addMember).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID, OTHER_ID, { readiness: "ready_now", note: "n" });
    m.addMember.mockResolvedValueOnce("duplicate");
    expect((await addMemberAction(ID, {}, form({ person: OTHER_ID, readiness: "ready_now" }))).fieldErrors?.person).toMatch(/already/);
    expect(await updateMemberAction(ID, OTHER_ID, {}, form({ readiness: "three_plus_years", note: "" }))).toEqual({ message: "Saved." });
    expect(m.updateMember).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, OTHER_ID, { readiness: "three_plus_years", note: "" });
    m.updateMember.mockResolvedValueOnce("note");
    expect((await updateMemberAction(ID, OTHER_ID, {}, form({ readiness: "ready_now" }))).fieldErrors?.note).toMatch(/500/);
    expect(await removeMemberAction(OTHER_ID)).toEqual({});
    expect(m.removeMember).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, OTHER_ID);
    m.removeMember.mockResolvedValueOnce(null);
    expect((await removeMemberAction(OTHER_ID)).error).toMatch(/already/);
    expect((await removeMemberAction("nope")).error).toMatch(/already/);
  });
});
