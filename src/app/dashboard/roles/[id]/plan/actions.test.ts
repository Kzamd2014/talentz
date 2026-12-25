import { beforeEach, expect, it, vi } from "vitest";
import * as plans from "@/lib/data/dev-plans";
import * as roles from "@/lib/data/role-profiles";
import { DB, expectRedirect, ID, OTHER_ID, PRACTITIONER, signIn, signOut } from "@/test/actions";
import { createRolePlanAction, type RolePlanInput } from "./actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/dev-plans", () => ({ createPlanWithGoals: vi.fn(async () => "plan-1") }));
vi.mock("@/lib/data/role-profiles", () => ({ getRoleProfile: vi.fn() }));

const create = vi.mocked(plans.createPlanWithGoals);
const getRole = vi.mocked(roles.getRoleProfile);
const ROLE = {
  id: ID,
  title: "Manager",
  family: "",
  summary: "",
  next: [],
  from: [],
  version: 7,
  competencies: [
    { name: "Planning Work", level: 4, looksLike: "Balances plans." },
    { name: "Money", level: 3, looksLike: "" },
  ],
};
const input = (over: Partial<RolePlanInput> = {}): RolePlanInput => ({ personId: OTHER_ID, title: "Towards Manager", reviewOn: "", goals: [{ key: "planning work", currentLevel: 2 }], ...over });

beforeEach(() => {
  vi.clearAllMocks();
  getRole.mockResolvedValue(ROLE);
  signIn();
});

it("needs a signed-in practitioner", async () => {
  signOut();
  await expectRedirect(createRolePlanAction(ID, input(), 7), "/sign-in");
  expect(getRole).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});

it("takes the name, target and note from the role, not the browser", async () => {
  const sneaky = input({ goals: [{ key: "planning work", currentLevel: 2, targetLevel: 5, competency: "X" } as never, { key: "not in the role", currentLevel: 1 }] });
  await expectRedirect(createRolePlanAction(ID, sneaky, 7), "/dashboard/plans/plan-1");
  expect(getRole).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID);
  expect(create).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, OTHER_ID, { title: "Towards Manager", reviewOn: null }, [
    { competency: "Planning Work", currentLevel: 2, targetLevel: 4, why: "Manager asks for level 4, Guiding. What that looks like: Balances plans." },
  ]);
});

it("explains what is wrong and saves nothing", async () => {
  expect((await createRolePlanAction(ID, input({ personId: "" }), 7)).errors?.person).toBeTruthy();
  expect((await createRolePlanAction(ID, input({ title: " ", reviewOn: "soon" }), 7)).errors).toMatchObject({ title: expect.any(String), reviewOn: expect.any(String) });
  expect((await createRolePlanAction(ID, input({ goals: [] }), 7)).errors?.goals).toMatch(/at least one/);
  for (const currentLevel of [0, 6, Number.NaN, 1.5]) {
    expect((await createRolePlanAction(ID, input({ goals: [{ key: "money", currentLevel }] }), 7)).errors?.levels?.money).toMatch(/Choose/);
  }
  expect((await createRolePlanAction(ID, input({ goals: [{ key: "money", currentLevel: 3 }] }), 7)).errors?.levels?.money).toMatch(/already meets/);
  expect((await createRolePlanAction(ID, null as never, 7)).errors?.person).toBeTruthy();
  expect((await createRolePlanAction(ID, input(), 6)).error).toMatch(/changed/);
  getRole.mockResolvedValueOnce(null);
  expect((await createRolePlanAction(ID, input(), 7)).error).toMatch(/no longer/);
  expect((await createRolePlanAction("nope", input(), 7)).error).toMatch(/no longer/);
  expect(create).not.toHaveBeenCalled();
  create.mockResolvedValueOnce(null);
  expect((await createRolePlanAction(ID, input(), 7)).errors?.person).toMatch(/no longer/);
});
