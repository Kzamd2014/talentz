import { beforeEach, describe, expect, it, vi } from "vitest";
import { expectRedirect, form } from "@/test/actions";
import { requestSignInLink, signInWithProvider, signOut } from "./actions";

const auth = vi.hoisted(() => ({ api: { signInMagicLink: vi.fn(), signInSocial: vi.fn(), signOut: vi.fn() } }));
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/headers", async () => (await import("@/test/actions")).headersMock);
vi.mock("@/lib/auth/config", () => ({ getAuth: () => auth }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("sign-in actions", () => {
  it("email a sign-in link to a tidied address, then show the check-email page", async () => {
    auth.api.signInMagicLink.mockResolvedValue({ status: true });
    await expectRedirect(requestSignInLink({}, form({ email: "  Pat@Org-A.test " })), "/sign-in/check-email");
    expect(auth.api.signInMagicLink).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({ email: "pat@org-a.test", callbackURL: "/dashboard", newUserCallbackURL: "/welcome" }),
      }),
    );
  });

  it("send no email when the bot check is on and fails", async () => {
    vi.stubEnv("TURNSTILE_SITE_KEY", "site-key");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret-key");
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: false }) }) as Response);
    vi.stubGlobal("fetch", fetchMock);
    const result = await requestSignInLink({}, form({ email: "pat@org-a.test", "cf-turnstile-response": "bad" }));
    expect(result).toEqual({ email: "pat@org-a.test", formError: expect.stringMatching(/check that you're a person/) });
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("send the email once the bot check passes", async () => {
    vi.stubEnv("TURNSTILE_SITE_KEY", "site-key");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret-key");
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ success: true, action: "sign-in" }) }) as Response));
    auth.api.signInMagicLink.mockResolvedValue({ status: true });
    await expectRedirect(requestSignInLink({}, form({ email: "pat@org-a.test", "cf-turnstile-response": "good" })), "/sign-in/check-email");
    vi.unstubAllGlobals();
  });

  it("refuse an invalid address without sending anything", async () => {
    expect(await requestSignInLink({}, form({ email: "pat" }))).toEqual({ error: "Enter a valid email address.", email: "pat" });
    expect(auth.api.signInMagicLink).not.toHaveBeenCalled();
  });

  it("say so plainly when the email can't be sent", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    auth.api.signInMagicLink.mockRejectedValue(new Error("smtp down"));
    const result = await requestSignInLink({}, form({ email: "pat@org-a.test" }));
    expect(result.error).toMatch(/couldn't send the email/);
    expect(JSON.stringify(result)).not.toContain("smtp");
  });

  it("send someone to Google, coming back to the dashboard or, the first time, to naming their organization", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "g-id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "g-secret");
    auth.api.signInSocial.mockResolvedValue({ url: "https://accounts.google.com/o/oauth2/auth?x=1", redirect: false });
    await expectRedirect(signInWithProvider("google"), "https://accounts.google.com/o/oauth2/auth?x=1");
    expect(auth.api.signInSocial).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({ provider: "google", callbackURL: "/dashboard", newUserCallbackURL: "/welcome", errorCallbackURL: "/sign-in" }),
      }),
    );
  });

  it("refuse a provider that isn't set up, or isn't one of ours", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "");
    vi.stubEnv("MICROSOFT_CLIENT_ID", "");
    expect((await signInWithProvider("google")).error).toMatch(/isn't available/);
    vi.stubEnv("GITHUB_CLIENT_ID", "x");
    expect((await signInWithProvider("github")).error).toMatch(/isn't available/);
    expect(auth.api.signInSocial).not.toHaveBeenCalled();
  });

  it("say so plainly when the provider can't be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("MICROSOFT_CLIENT_ID", "m-id");
    vi.stubEnv("MICROSOFT_CLIENT_SECRET", "m-secret");
    auth.api.signInSocial.mockRejectedValue(new Error("network down"));
    const result = await signInWithProvider("microsoft");
    expect(result.error).toMatch(/couldn't reach the sign-in service/);
    expect(JSON.stringify(result)).not.toContain("network");
  });

  it("sign out and go back to sign-in", async () => {
    await expectRedirect(signOut(), "/sign-in");
    expect(auth.api.signOut).toHaveBeenCalledTimes(1);
  });
});
