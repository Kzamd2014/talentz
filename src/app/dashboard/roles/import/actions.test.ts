import { beforeEach, expect, it, vi } from "vitest";
import * as roles from "@/lib/data/role-profiles";
import { DB, expectRedirect, PRACTITIONER, signIn, signOut } from "@/test/actions";
import { importRolesAction, previewRolesAction } from "./actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
const PLAN = { add: ["Lead"], existing: [], unknownNext: [] };
vi.mock("@/lib/data/role-profiles", () => ({ planRoleImport: vi.fn(), importRoles: vi.fn() }));

const m = vi.mocked(roles);
const FILE = "Role,Competency,Level\nLead,Planning,3\nBad,Planning,9";
const READ = [{ title: "Lead", family: "", summary: "", competencies: [{ name: "Planning", level: 3, looksLike: "" }], next: [] }];

beforeEach(() => {
  vi.clearAllMocks();
  m.planRoleImport.mockResolvedValue(PLAN);
  m.importRoles.mockResolvedValue(PLAN);
  signIn();
});

it("need a signed-in practitioner", async () => {
  signOut();
  await expectRedirect(previewRolesAction(FILE), "/sign-in");
  await expectRedirect(importRolesAction(FILE), "/sign-in");
  expect(m.planRoleImport).not.toHaveBeenCalled();
  expect(m.importRoles).not.toHaveBeenCalled();
});

it("preview changes nothing; import adds to the practitioner's organization", async () => {
  expect(await previewRolesAction(FILE)).toMatchObject({ ok: true, result: PLAN, problems: [{ line: 3, role: "Bad" }] });
  expect(m.planRoleImport).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, READ);
  expect(m.importRoles).not.toHaveBeenCalled();
  expect(await importRolesAction(FILE)).toMatchObject({ ok: true, result: PLAN });
  expect(m.importRoles).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, READ);
});

it("explain a bad file or too many roles", async () => {
  expect(await previewRolesAction("nope")).toMatchObject({ ok: false });
  expect(await importRolesAction(null as never)).toMatchObject({ ok: false });
  expect(m.importRoles).not.toHaveBeenCalled();
  m.planRoleImport.mockResolvedValueOnce(null);
  m.importRoles.mockResolvedValueOnce(null);
  expect(await previewRolesAction(FILE)).toMatchObject({ ok: false, error: expect.stringMatching(/300/) });
  expect(await importRolesAction(FILE)).toMatchObject({ ok: false, error: expect.stringMatching(/300/) });
});
