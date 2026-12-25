import { beforeEach, describe, expect, it, vi } from "vitest";
import * as roles from "@/lib/data/role-profiles";
import { DB, expectRedirect, form, ID, OTHER_ID, PRACTITIONER, signIn, signOut } from "@/test/actions";
import { addExampleRolesAction, addPathStepAction, deleteRoleProfileAction, removePathStepAction, saveRoleAction } from "./actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/role-profiles", () => ({
  createRoleProfile: vi.fn(async () => ({ ok: true, id: ID })),
  updateRoleProfile: vi.fn(async () => ({ ok: true, id: ID })),
  deleteRoleProfile: vi.fn(async () => true),
  addPathStep: vi.fn(async () => "ok"),
  removePathStep: vi.fn(async () => true),
  addExampleRoles: vi.fn(async () => "ok"),
}));

const m = vi.mocked(roles);
const ROLE = { title: "Lead", family: "", summary: "", competencies: [{ name: "Planning", level: 3, looksLike: "" }] };

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

it("every action needs a signed-in practitioner", async () => {
  signOut();
  await expectRedirect(saveRoleAction(null, ROLE, 0), "/sign-in");
  await expectRedirect(saveRoleAction(ID, ROLE, 0), "/sign-in");
  await expectRedirect(deleteRoleProfileAction(ID), "/sign-in");
  await expectRedirect(addPathStepAction(ID, {}, form({ to: OTHER_ID })), "/sign-in");
  await expectRedirect(removePathStepAction(ID, OTHER_ID), "/sign-in");
  await expectRedirect(addExampleRolesAction(), "/sign-in");
  for (const fn of Object.values(m)) expect(fn).not.toHaveBeenCalled();
});

describe("roles", () => {
  it("are saved in the practitioner's organization, then opened", async () => {
    await expectRedirect(saveRoleAction(null, ROLE, 0), `/dashboard/roles/${ID}`);
    expect(m.createRoleProfile).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ROLE);
    await expectRedirect(saveRoleAction(ID, ROLE, 12), `/dashboard/roles/${ID}`);
    expect(m.updateRoleProfile).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID, ROLE, 12);
    await expectRedirect(deleteRoleProfileAction(ID), "/dashboard/roles");
    expect(m.deleteRoleProfile).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID);
  });

  it("explain what is wrong", async () => {
    expect((await saveRoleAction(null, { ...ROLE, title: "" }, 0)).errors?.title).toBeTruthy();
    expect((await saveRoleAction(null, null, 0)).errors?.list).toBeTruthy();
    expect((await saveRoleAction("nope", ROLE, 0)).error).toMatch(/no longer/);
    expect(m.createRoleProfile).not.toHaveBeenCalled();
    m.updateRoleProfile.mockResolvedValueOnce({ ok: false, reason: "changed" });
    expect((await saveRoleAction(ID, ROLE, 1)).error).toMatch(/Someone else/);
    m.createRoleProfile.mockResolvedValueOnce({ ok: false, reason: "title-taken" });
    expect((await saveRoleAction(null, ROLE, 0)).errors?.title).toMatch(/already/);
    m.createRoleProfile.mockResolvedValueOnce({ ok: false, reason: "too-many" });
    expect((await saveRoleAction(null, ROLE, 0)).error).toMatch(/300/);
    m.deleteRoleProfile.mockResolvedValueOnce(false);
    expect((await deleteRoleProfileAction(ID)).error).toMatch(/no longer/);
    expect((await deleteRoleProfileAction("nope")).error).toMatch(/no longer/);
  });
});

it("path steps and examples explain refusals", async () => {
  expect(await addPathStepAction(ID, {}, form({ to: OTHER_ID }))).toEqual({ message: "Next role added." });
  expect(m.addPathStep).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID, OTHER_ID);
  expect((await addPathStepAction(ID, {}, form({ to: "" }))).fieldErrors?.to).toMatch(/Choose/);
  expect((await addPathStepAction("nope", {}, form({ to: OTHER_ID }))).error).toBeTruthy();
  m.addPathStep.mockResolvedValueOnce("duplicate");
  expect((await addPathStepAction(ID, {}, form({ to: OTHER_ID }))).fieldErrors?.to).toMatch(/already/);
  expect(await removePathStepAction(ID, OTHER_ID)).toEqual({});
  expect(m.removePathStep).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID, OTHER_ID);
  m.removePathStep.mockResolvedValueOnce(false);
  expect((await removePathStepAction(ID, OTHER_ID)).error).toMatch(/already/);
  expect(await addExampleRolesAction()).toEqual({});
  m.addExampleRoles.mockResolvedValueOnce("not-empty");
  expect(await addExampleRolesAction()).toEqual({});
  m.addExampleRoles.mockResolvedValueOnce("not-found");
  expect((await addExampleRolesAction()).error).toBeTruthy();
});
