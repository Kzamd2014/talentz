import { beforeEach, describe, expect, it, vi } from "vitest";
import { expectRedirect } from "@/test/actions";
import { getSignedInUser, requireManager, requirePractitioner } from "./session";

const state = vi.hoisted(() => ({ session: null as unknown, row: undefined as unknown }));
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/headers", async () => (await import("@/test/actions")).headersMock);
vi.mock("./config", () => ({ getAuth: () => ({ api: { getSession: async () => state.session } }) }));
vi.mock("@/db", () => {
  const chain = { delete: () => ({ where: async () => {} }), select: () => chain, from: () => chain, leftJoin: () => chain, where: async () => (state.row ? [state.row] : []) };
  return { getDb: () => chain };
});

const row = { id: "user-a", email: "pat@org-a.test", name: "Pat", orgId: "org-a", orgName: "Org A", role: "owner" };

const signedInSession = (session: { companyOrgId?: string; createdAt?: Date } = {}) => ({ user: { id: "user-a" }, session: { createdAt: new Date(), ...session } });

beforeEach(() => {
  state.session = signedInSession();
  state.row = row;
});

describe("requirePractitioner", () => {
  it("sends signed-out visitors to sign-in and people without an organization to setup", async () => {
    state.session = null;
    await expectRedirect(requirePractitioner(), "/sign-in");
    state.session = signedInSession();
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

describe("a company sign-in", () => {
  it("counts for 24 hours from when it began, and only in its own organization", async () => {
    const hoursAgo = (n: number) => new Date(Date.now() - n * 3_600_000);
    state.session = signedInSession({ companyOrgId: "org-a", createdAt: hoursAgo(23) });
    expect((await requirePractitioner()).orgId).toBe("org-a");
    state.session = signedInSession({ companyOrgId: "org-a", createdAt: hoursAgo(24.1) });
    await expectRedirect(requirePractitioner(), "/sign-in");
    state.session = signedInSession({ companyOrgId: "org-b" });
    await expectRedirect(requirePractitioner(), "/sign-in");
    // Email links and Google or Microsoft sign-ins last as they always have.
    state.session = signedInSession({ createdAt: hoursAgo(100) });
    expect((await requirePractitioner()).orgId).toBe("org-a");
  });
});

describe("someone whose organization requires company sign-in", () => {
  it("counts as signed out, and is told why, until they use it", async () => {
    state.row = { ...row, role: "practitioner", mustUseCompany: true };
    await expectRedirect(requirePractitioner(), "/sign-in?error=company_required");
    await expectRedirect(requireManager(), "/sign-in?error=company_required");
    expect(await getSignedInUser()).toBeNull();
    state.session = signedInSession({ companyOrgId: "org-a" });
    expect((await requirePractitioner()).userId).toBe("user-a");
    // Another organization's service doesn't count.
    state.session = signedInSession({ companyOrgId: "org-b" });
    await expectRedirect(requirePractitioner(), "/sign-in");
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
    state.session = signedInSession();
    state.row = { ...row, orgId: null, orgName: null, role: null };
    await expectRedirect(requireManager(), "/welcome");
  });
});
