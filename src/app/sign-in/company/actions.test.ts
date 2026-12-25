import { beforeEach, describe, expect, it, vi } from "vitest";
import { expectRedirect, form } from "@/test/actions";
import { startCompanySignIn } from "./actions";

const mocks = vi.hoisted(() => ({ serviceForEmail: vi.fn(), startAtService: vi.fn(), set: vi.fn() }));
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/headers", () => ({ cookies: async () => ({ set: mocks.set }) }));
vi.mock("@/db", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/data/company-sign-in", () => ({ serviceForEmail: mocks.serviceForEmail }));
vi.mock("@/lib/sso/oidc", () => ({ startAtService: mocks.startAtService }));

const service = { orgId: "org-1", version: "v1" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-for-company-sign-in-0123456789");
  vi.stubEnv("APP_URL", "http://localhost:3000");
});

describe("startCompanySignIn", () => {
  it("sends someone to their organization's service, keeping the attempt in a cookie they can't read", async () => {
    mocks.serviceForEmail.mockResolvedValue(service);
    mocks.startAtService.mockResolvedValue({ url: "https://id.example/start", attempt: { state: "s-secret", nonce: "n-secret", verifier: "v-secret" } });
    await expectRedirect(startCompanySignIn({}, form({ email: "  Pat@Org-A.test " })), "https://id.example/start");
    expect(mocks.startAtService).toHaveBeenCalledWith(service, expect.stringMatching(/\/sign-in\/company\/return\/org-1$/), "pat@org-a.test");
    const cookie = mocks.set.mock.calls[0][0];
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "lax" });
    expect(cookie.value).not.toMatch(/secret/);
  });

  it("asks for a valid address, and contacts no service without one", async () => {
    expect(await startCompanySignIn({}, form({ email: "pat" }))).toEqual({ error: "Enter a valid email address.", email: "pat" });
    expect(mocks.serviceForEmail).not.toHaveBeenCalled();
  });

  it("points back to the email link when no service covers the address", async () => {
    mocks.serviceForEmail.mockResolvedValue(null);
    expect((await startCompanySignIn({}, form({ email: "pat@org-a.test" }))).error).toMatch(/isn't set up for that address/);
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it("says so plainly when the service can't be reached, without its details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.serviceForEmail.mockResolvedValue(service);
    mocks.startAtService.mockRejectedValue(new Error("10.0.0.5 refused"));
    const result = await startCompanySignIn({}, form({ email: "pat@org-a.test" }));
    expect(result.error).toMatch(/couldn't reach/);
    expect(JSON.stringify([result, log.mock.calls])).not.toContain("10.0.0.5");
    log.mockRestore();
  });
});
