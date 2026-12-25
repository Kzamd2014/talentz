// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CLIENT, type FakeService, fakeService } from "@/test/fake-service";
import { cleanIssuer, finishAtService, startAtService } from "./oidc";

let fake: FakeService;
beforeAll(async () => {
  vi.stubEnv("COMPANY_SIGN_IN_ALLOW_PRIVATE", "on");
  fake = await fakeService();
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await fake.close();
});
beforeEach(() => {
  fake.broken = {};
  fake.says = { sub: "person-1", email: "pat@example.com", name: "Pat", groups: ["admins"] };
  fake.asked.length = 0;
});

const BACK = "http://localhost:3000/sign-in/company/return/org-1";
/** A new version each time, so nothing remembered from another test is used. */
const service = (over = {}) => ({ orgId: "org-1", version: crypto.randomUUID(), issuer: fake.url, clientId: CLIENT.id, clientSecret: CLIENT.secret, ...over });

async function go(over = {}, change: (back: URL, attempt: { state: string; nonce: string; verifier: string }) => void = () => {}) {
  const s = service(over);
  const { url, attempt } = await startAtService(s, BACK, "pat@example.com");
  const back = new URL(fake.approve(url));
  change(back, attempt);
  return finishAtService(s, back, attempt);
}

describe("signing in at an organization's service", () => {
  it("asks only for an email address, with a one-time state, a nonce and PKCE", async () => {
    const { url, attempt } = await startAtService(service(), BACK, "pat@example.com");
    const asked = Object.fromEntries(new URL(url).searchParams);
    expect(asked).toMatchObject({ client_id: CLIENT.id, response_type: "code", scope: "openid email", redirect_uri: BACK, state: attempt.state, nonce: attempt.nonce, code_challenge_method: "S256", login_hint: "pat@example.com" });
    expect(url).not.toContain(attempt.verifier);
    expect(url).not.toContain(CLIENT.secret);
    const again = await startAtService(service(), BACK);
    expect(again.attempt.state).not.toBe(attempt.state);
  });

  it("keeps only the lasting id and the address from a good reply", async () => {
    expect(await go()).toEqual({ issuer: fake.url, subject: "person-1", email: "pat@example.com", emailVerified: undefined, hostedDomain: undefined, guest: false });
    expect(fake.asked.find((a) => a.path === "/token")!.auth).toMatch(/^Basic /);
  });

  it("sends the secret in the form when that is what the service lists", async () => {
    fake.broken = { metadata: { token_endpoint_auth_methods_supported: ["client_secret_post"] } };
    await go();
    const token = fake.asked.find((a) => a.path === "/token")!;
    expect(token.auth).toBeUndefined();
    expect(token.body.get("client_secret")).toBe(CLIENT.secret);
  });

  it("notes a Microsoft guest or an address the tenant hasn't verified", async () => {
    for (const claim of [{ acct: 1 }, { xms_edov: false }, { xms_edov: "0" }]) {
      fake.says = { sub: "p", email: "pat@example.com", ...claim };
      expect((await go()).guest).toBe(true);
    }
  });

  it("refuses a reply that is forged, for someone else, replayed or out of date", async () => {
    for (const broken of [{ signature: true }, { alg: "none" as const }, { issuer: "https://evil.example" }, { audience: "another-app" }, { nonce: "another-attempt" }, { expired: true }, { tokenStatus: 401 }]) {
      fake.broken = broken;
      await expect(go(), JSON.stringify(broken)).rejects.toThrow();
    }
  });

  it("refuses a return with another state, another verifier, or a code used before", async () => {
    await expect(go({}, (back) => back.searchParams.set("state", "other"))).rejects.toThrow();
    await expect(go({}, (_b, attempt) => (attempt.verifier = "x".repeat(43)))).rejects.toThrow();
    const s = service();
    const { url, attempt } = await startAtService(s, BACK);
    const back = new URL(fake.approve(url));
    await finishAtService(s, back, attempt);
    await expect(finishAtService(s, back, attempt)).rejects.toThrow();
    await expect(go({ clientSecret: "wrong" })).rejects.toThrow();
  });

  it("refuses a service that describes itself as another, or whose sign-in page isn't a web address", async () => {
    for (const metadata of [{ issuer: "https://other.example" }, { issuer: "https://login.microsoftonline.com/{tenantid}/v2.0" }, { authorization_endpoint: "javascript:alert(1)" }, { authorization_endpoint: undefined }]) {
      fake.broken = { metadata };
      await expect(startAtService(service(), BACK), JSON.stringify(metadata)).rejects.toThrow();
    }
  });

  it("never lets a service's own description lead to a private address", async () => {
    vi.stubEnv("COMPANY_SIGN_IN_ALLOW_PRIVATE", "");
    try {
      await expect(startAtService(service(), BACK)).rejects.toThrow();
      expect(fake.asked).toEqual([]);
    } finally {
      vi.stubEnv("COMPANY_SIGN_IN_ALLOW_PRIVATE", "on");
    }
  });
});

describe("the service's address", () => {
  it("is tidied, and kept as the service writes it", () => {
    const issuer = (raw: string) => cleanIssuer(raw, false);
    expect(issuer(" https://Acme.okta.com ")).toEqual({ ok: true, issuer: "https://acme.okta.com" });
    expect(issuer("https://acme.eu.auth0.com/")).toEqual({ ok: true, issuer: "https://acme.eu.auth0.com/" });
    expect(issuer("https://acme.okta.com/oauth2/default/.well-known/openid-configuration")).toEqual({ ok: true, issuer: "https://acme.okta.com/oauth2/default" });
    expect(issuer("https://login.microsoftonline.com/0f8fad5b-d9cb-469f-a165-70867728950e/v2.0")).toMatchObject({ ok: true });
  });

  it("can't be private, plain http, or one every organization shares", () => {
    for (const raw of ["", "acme", "http://acme.okta.com", "https://localhost", "https://10.0.0.1", "https://a:b@acme.okta.com", "https://acme.okta.com?x=1", "javascript:alert(1)", null]) {
      expect(cleanIssuer(raw, false), String(raw)).toEqual({ ok: false, reason: "invalid" });
    }
    for (const tenant of ["common", "organizations", "consumers", "COMMON", "9188040d-6c67-4c5b-b112-36a304b66dad"]) {
      expect(cleanIssuer(`https://login.microsoftonline.com/${tenant}/v2.0`, false)).toEqual({ ok: false, reason: "shared" });
    }
  });
});
