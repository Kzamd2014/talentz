import { beforeEach, describe, expect, it, vi } from "vitest";
import * as orgs from "@/lib/data/organizations";
import { DB, expectRedirect, form, sessionMock } from "@/test/actions";
import { createOrganization } from "./actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/organizations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/data/organizations")>()),
  createOrganizationForUser: vi.fn(),
}));

const create = vi.mocked(orgs.createOrganizationForUser);
const newUser = { id: "user-a", email: "pat@org-a.test", orgId: null, orgName: null };

beforeEach(() => vi.clearAllMocks());

describe("organization setup action", () => {
  it("needs a signed-in user", async () => {
    sessionMock.getSignedInUser.mockResolvedValue(null);
    await expectRedirect(createOrganization({}, form({ name: "Acme" })), "/sign-in");
    expect(create).not.toHaveBeenCalled();
  });

  it("won't make a second organization for someone who has one", async () => {
    sessionMock.getSignedInUser.mockResolvedValue({ ...newUser, orgId: "org-a", orgName: "Org A" });
    await expectRedirect(createOrganization({}, form({ name: "Other" })), "/dashboard");
    expect(create).not.toHaveBeenCalled();
  });

  it("creates the organization for the signed-in user only", async () => {
    sessionMock.getSignedInUser.mockResolvedValue(newUser);
    await expectRedirect(createOrganization({}, form({ name: "  Acme   Ltd ", userId: "user-b" })), "/dashboard");
    expect(create).toHaveBeenCalledWith(DB, "user-a", "Acme Ltd");
  });

  it("asks again for a missing name", async () => {
    sessionMock.getSignedInUser.mockResolvedValue(newUser);
    expect((await createOrganization({}, form({ name: "   " }))).error).toMatch(/organization's name/);
    expect(create).not.toHaveBeenCalled();
  });
});
