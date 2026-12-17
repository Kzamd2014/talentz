import { beforeEach, describe, expect, it, vi } from "vitest";
import * as succession from "@/lib/data/succession";
import { DB, expectRedirect, form, ID, OTHER_ID, PRACTITIONER, signIn, signOut } from "@/test/actions";
import {
  addSuccessorAction,
  createRoleAction,
  deleteRoleAction,
  removeSuccessorAction,
  updateRoleAction,
  updateSuccessorAction,
} from "./actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/succession", async (original) => ({
  ...(await original<typeof import("@/lib/data/succession")>()),
  createRole: vi.fn(async () => ({ ok: true, id: ID })),
  updateRole: vi.fn(async () => ({ ok: true, id: ID })),
  deleteRole: vi.fn(async () => true),
  addSuccessor: vi.fn(async () => "ok"),
  updateSuccessor: vi.fn(async () => "ok"),
  removeSuccessor: vi.fn(async () => ID),
}));

const m = vi.mocked(succession);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("createRoleAction", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(createRoleAction({}, form({ title: "CFO" })), "/sign-in");
    expect(m.createRole).not.toHaveBeenCalled();
  });

  it("checks the fields", async () => {
    expect((await createRoleAction({}, form({ title: " " }))).fieldErrors?.title).toMatch(/title/);
    expect((await createRoleAction({}, form({ title: "CFO", team: "nope" }))).fieldErrors?.team).toBeTruthy();
    expect((await createRoleAction({}, form({ title: "CFO", holder: "nope" }))).fieldErrors?.holder).toBeTruthy();
    expect(m.createRole).not.toHaveBeenCalled();
  });

  it("adds the role in the practitioner's organization and opens it", async () => {
    await expectRedirect(createRoleAction({}, form({ title: " CFO ", team: ID, holder: "" })), `/dashboard/succession/${ID}`);
    expect(m.createRole).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, { title: "CFO", teamId: ID, holderPersonId: null });
    m.createRole.mockResolvedValueOnce({ ok: false, reason: "holder" });
    expect((await createRoleAction({}, form({ title: "CFO", holder: OTHER_ID }))).fieldErrors?.holder).toMatch(/no longer/);
  });
});

describe("updateRoleAction and deleteRoleAction", () => {
  it("need a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(updateRoleAction(ID, {}, form({ title: "CFO" })), "/sign-in");
    await expectRedirect(deleteRoleAction(ID), "/sign-in");
    expect(m.updateRole).not.toHaveBeenCalled();
    expect(m.deleteRole).not.toHaveBeenCalled();
  });

  it("save and delete in the practitioner's organization", async () => {
    expect(await updateRoleAction(ID, {}, form({ title: "CFO", holder: OTHER_ID }))).toEqual({ message: "Role saved." });
    expect(m.updateRole).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID, { title: "CFO", teamId: null, holderPersonId: OTHER_ID });
    m.updateRole.mockResolvedValueOnce({ ok: false, reason: "not-found" });
    expect(await updateRoleAction(ID, {}, form({ title: "CFO" }))).toEqual({ error: "This role no longer exists." });
    expect(await updateRoleAction("nope", {}, form({ title: "CFO" }))).toEqual({ error: "This role no longer exists." });
    await expectRedirect(deleteRoleAction(ID), "/dashboard/succession");
    expect(m.deleteRole).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID);
    m.deleteRole.mockResolvedValueOnce(false);
    expect(await deleteRoleAction(ID)).toEqual({ error: "This role no longer exists." });
  });
});

describe("successor actions", () => {
  it("need a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(addSuccessorAction(ID, {}, form({ person: OTHER_ID, readiness: "ready_now" })), "/sign-in");
    await expectRedirect(updateSuccessorAction(ID, OTHER_ID, {}, form({ readiness: "ready_now" })), "/sign-in");
    await expectRedirect(removeSuccessorAction(OTHER_ID), "/sign-in");
    expect(m.addSuccessor).not.toHaveBeenCalled();
    expect(m.updateSuccessor).not.toHaveBeenCalled();
    expect(m.removeSuccessor).not.toHaveBeenCalled();
  });

  it("add with a person and readiness, and explain refusals", async () => {
    expect((await addSuccessorAction(ID, {}, form({ person: "", readiness: "ready_now" }))).fieldErrors?.person).toBeTruthy();
    expect((await addSuccessorAction(ID, {}, form({ person: OTHER_ID, readiness: "soon" }))).fieldErrors?.readiness).toBeTruthy();
    expect(await addSuccessorAction(ID, {}, form({ person: OTHER_ID, readiness: "ready_now", note: "n" }))).toEqual({ message: "Successor added." });
    expect(m.addSuccessor).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID, OTHER_ID, { readiness: "ready_now", note: "n" });
    m.addSuccessor.mockResolvedValueOnce("holder");
    expect((await addSuccessorAction(ID, {}, form({ person: OTHER_ID, readiness: "ready_now" }))).fieldErrors?.person).toMatch(/hold this role/);
    m.addSuccessor.mockResolvedValueOnce("duplicate");
    expect((await addSuccessorAction(ID, {}, form({ person: OTHER_ID, readiness: "ready_now" }))).fieldErrors?.person).toMatch(/already/);
  });

  it("update and remove in the practitioner's organization", async () => {
    expect(await updateSuccessorAction(ID, OTHER_ID, {}, form({ readiness: "three_plus_years", note: "" }))).toEqual({ message: "Saved." });
    expect(m.updateSuccessor).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, OTHER_ID, { readiness: "three_plus_years", note: "" });
    m.updateSuccessor.mockResolvedValueOnce("not-found");
    expect(await updateSuccessorAction(ID, OTHER_ID, {}, form({ readiness: "ready_now" }))).toEqual({ error: "This role or person no longer exists." });
    expect(await removeSuccessorAction(OTHER_ID)).toEqual({});
    expect(m.removeSuccessor).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, OTHER_ID);
    m.removeSuccessor.mockResolvedValueOnce(null);
    expect(await removeSuccessorAction(OTHER_ID)).toEqual({ error: "This successor was already removed." });
  });
});
