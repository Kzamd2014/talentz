import { beforeEach, describe, expect, it, vi } from "vitest";
import { expectRedirect } from "@/test/actions";
import { requireManager, requirePractitioner } from "./session";

const state = vi.hoisted(() => ({ session: null as unknown, row: undefined as unknown }));
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/headers", async () => (await import("@/test/actions")).headersMock);
vi.mock("./config", () => ({ getAuth: () => ({ api: { getSession: async () => state.session } }) }));
vi.mock("@/db", () => {
  const chain = { select: () => chain, from: () => chain, leftJoin: () => chain, where: async () => (state.row ? [state.row] : []) };
  return { getDb: () => chain };
});

const row = { id: "user-a", email: "pat@org-a.test", name: "Pat", orgId: "org-a", orgName: "Org A", role: "owner" };

beforeEach(() => {
  state.session = { user: { id: "user-a" } };
  state.row = row;
});

describe("requirePractitioner", () => {
  it("sends signed-out visitors to sign-in and people without an organization to setup", async () => {
    state.session = null;
    await expectRedirect(requirePractitioner(), "/sign-in");
    state.session = { user: { id: "user-a" } };
    state.row = { ...row, orgId: null, orgName: null, role: null };
    await expectRedirect(requirePractitioner(), "/welcome");
  });

  it("reads the role from the database, and treats a missing role as practitioner", async () => {
    expect(await requirePractitioner()).toEqual({ userId: "user-a", email: "pat@org-a.test", orgId: "org-a", orgName: "Org A", role: "owner" });
    state.row = { ...row, role: null };
    expect((await requirePractitioner()).role).toBe("practitioner");
    state.row = { ...row, role: "practitioner" };
    expect((await requirePractitioner()).role).toBe("practitioner");
  });

  it("sends managers to the manager view, so no dashboard page or action runs for them", async () => {
    state.row = { ...row, role: "manager" };
    await expectRedirect(requirePractitioner(), "/manager");
  });
});

describe("requireManager", () => {
  it("lets managers in", async () => {
    state.row = { ...row, role: "manager" };
    expect(await requireManager()).toEqual({ userId: "user-a", email: "pat@org-a.test", name: "Pat", orgId: "org-a", orgName: "Org A" });
  });

  it("sends owners and practitioners to the dashboard", async () => {
    for (const role of ["owner", "practitioner", null]) {
      state.row = { ...row, role };
      await expectRedirect(requireManager(), "/dashboard");
    }
  });

  it("sends signed-out visitors to sign-in and people without an organization to setup", async () => {
    state.session = null;
    await expectRedirect(requireManager(), "/sign-in");
    state.session = { user: { id: "user-a" } };
    state.row = { ...row, orgId: null, orgName: null, role: null };
    await expectRedirect(requireManager(), "/welcome");
  });
});
