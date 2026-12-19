import { describe, expect, it, vi } from "vitest";
import { refuseUnconfirmedSocialSignUp } from "./config";
import {
  enabledSocialProviders,
  isSocialProvider,
  microsoftEmailVerified,
  socialProvidersConfig,
  socialSignInErrorMessage,
} from "./social";

vi.mock("@/db", () => ({ getDb: () => ({}), schema: {} }));

const google = { GOOGLE_CLIENT_ID: "g-id", GOOGLE_CLIENT_SECRET: "g-secret" };
const microsoft = { MICROSOFT_CLIENT_ID: "m-id", MICROSOFT_CLIENT_SECRET: "m-secret" };

describe("Google and Microsoft sign-in settings", () => {
  it("is off with no keys, so email links alone still work", () => {
    expect(enabledSocialProviders({})).toEqual([]);
    expect(socialProvidersConfig({})).toEqual({});
  });

  it("turns each provider on only when both its id and secret are set", () => {
    expect(enabledSocialProviders({ GOOGLE_CLIENT_ID: "g-id" })).toEqual([]);
    expect(enabledSocialProviders({ ...google, MICROSOFT_CLIENT_ID: "m-id", MICROSOFT_CLIENT_SECRET: "  " })).toEqual(["google"]);
    expect(enabledSocialProviders({ ...google, ...microsoft })).toEqual(["google", "microsoft"]);
    expect(enabledSocialProviders({ MICROSOFT_CLIENT_ID: '"m-id"', MICROSOFT_CLIENT_SECRET: "'m-secret'" })).toEqual(["microsoft"]);
  });

  it("asks Microsoft for sign-in only, for work and school accounts unless a tenant is set", () => {
    const config = socialProvidersConfig(microsoft);
    expect(config.microsoft).toMatchObject({
      clientId: "m-id",
      tenantId: "organizations",
      disableDefaultScope: true,
      scope: ["openid", "profile", "email"],
      disableProfilePhoto: true,
    });
    expect(socialProvidersConfig({ ...microsoft, MICROSOFT_TENANT_ID: "tenant-1" }).microsoft?.tenantId).toBe("tenant-1");
  });

  it("keeps no profile photos or names, which anyone can set at the provider", () => {
    const config = socialProvidersConfig({ ...google, ...microsoft });
    expect(config.google?.mapProfileToUser()).toEqual({ name: "", image: undefined });
    expect(config.microsoft?.mapProfileToUser({ email: "a@b.test" })).toEqual({ name: "", image: undefined });
  });

  it("counts a Microsoft email as confirmed only with the verified-domain claim", () => {
    expect(microsoftEmailVerified({ email: "pat@org.test", xms_edov: true })).toBe(true);
    expect(microsoftEmailVerified({ email: "pat@org.test", xms_edov: "1" })).toBe(true);
    expect(microsoftEmailVerified({ email: "pat@org.test", xms_edov: false })).toBe(false);
    expect(microsoftEmailVerified({ email: "pat@org.test" })).toBe(false);
    expect(microsoftEmailVerified({ xms_edov: true })).toBe(false);
    expect(socialProvidersConfig(microsoft).microsoft?.mapProfileToUser({ email: "pat@org.test", xms_edov: true })).toEqual({
      name: "",
      image: undefined,
      emailVerified: true,
    });
  });

  it("knows only its own providers", () => {
    expect(isSocialProvider("google")).toBe(true);
    expect(isSocialProvider("github")).toBe(false);
    expect(isSocialProvider(undefined)).toBe(false);
  });
});

describe("unconfirmed emails", () => {
  it("refuses to make an account from Google or Microsoft when the email isn't confirmed", async () => {
    expect(await refuseUnconfirmedSocialSignUp({ emailVerified: false }, { path: "/callback/:id" })).toBe(false);
    expect(await refuseUnconfirmedSocialSignUp({ emailVerified: true }, { path: "/callback/:id" })).toBeUndefined();
  });

  it("leaves email-link and demo accounts alone", async () => {
    expect(await refuseUnconfirmedSocialSignUp({ emailVerified: true }, { path: "/magic-link/verify" })).toBeUndefined();
    expect(await refuseUnconfirmedSocialSignUp({ emailVerified: false }, { path: "/sign-in/anonymous" })).toBeUndefined();
    expect(await refuseUnconfirmedSocialSignUp({ emailVerified: false }, null)).toBeUndefined();
  });
});

describe("sign-in error messages", () => {
  it("explains a cancelled or unconfirmed sign-in, and never echoes what the provider sent", () => {
    expect(socialSignInErrorMessage(undefined)).toBeUndefined();
    expect(socialSignInErrorMessage("access_denied")).toMatch(/cancelled/);
    expect(socialSignInErrorMessage("account_not_linked")).toMatch(/didn't confirm your email/);
    expect(socialSignInErrorMessage("unable_to_create_user")).toMatch(/didn't confirm your email/);
    const odd = socialSignInErrorMessage("<script>x</script>");
    expect(odd).toMatch(/Something went wrong/);
    expect(odd).not.toContain("script");
  });
});
