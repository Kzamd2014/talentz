import { beforeEach, expect, it, vi } from "vitest";
import * as roles from "@/lib/data/role-profiles";
import { DB, expectRedirect, PRACTITIONER, signIn, signOut } from "@/test/actions";
import { GET } from "./route";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/role-profiles", () => ({ rolesForFile: vi.fn(async () => [{ title: "Lead", family: "", summary: "", competencies: [{ name: "Planning", level: 3, looksLike: "" }], next: [] }]) }));

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

it("needs a signed-in practitioner", async () => {
  signOut();
  await expectRedirect(GET(new Request("http://x.test/file")), "/sign-in");
  expect(roles.rolesForFile).not.toHaveBeenCalled();
});

it("gives the organization's roles, or the examples", async () => {
  const own = await GET(new Request("http://x.test/file"));
  expect(roles.rolesForFile).toHaveBeenCalledWith(DB, PRACTITIONER.orgId);
  expect(own.headers.get("Content-Disposition")).toBe('attachment; filename="roles.csv"');
  expect(await own.text()).toContain('"Lead","","","Planning","3","",""');
  const example = await GET(new Request("http://x.test/file?example"));
  expect(await example.text()).toContain("Quality lead");
  expect(roles.rolesForFile).toHaveBeenCalledTimes(1);
});
