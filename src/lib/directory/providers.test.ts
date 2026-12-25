import { describe, expect, it, vi } from "vitest";
import { authorizeUrl, directorySettings, enabledDirectoryProviders, exchangeCode, readDirectoryId, revokeAccess } from "./providers";

const ENV = {
  DIRECTORY_MICROSOFT_CLIENT_ID: "ms-id",
  DIRECTORY_MICROSOFT_CLIENT_SECRET: "ms-secret",
  DIRECTORY_MICROSOFT_TENANT_ID: "11111111-2222-3333-4444-555555555555",
  DIRECTORY_GOOGLE_CLIENT_ID: "g-id",
  DIRECTORY_GOOGLE_CLIENT_SECRET: "g-secret",
};
const ms = directorySettings("microsoft", ENV)!;
const google = directorySettings("google", ENV)!;
const GRAPH = "https://graph.microsoft.com/User.Read.All";
const ADMIN = "https://www.googleapis.com/auth/admin.directory.user.readonly";
const answer = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
const swap = { code: "the-code", verifier: "the-verifier", redirectUri: "https://t.test/cb" };

describe("which providers are set up", () => {
  it("needs every key, and never the sign-in ones", () => {
    expect(enabledDirectoryProviders(ENV)).toEqual(["microsoft", "google"]);
    expect(enabledDirectoryProviders({})).toEqual([]);
    expect(enabledDirectoryProviders({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b", MICROSOFT_CLIENT_ID: "c", MICROSOFT_CLIENT_SECRET: "d" })).toEqual([]);
    expect(enabledDirectoryProviders({ ...ENV, DIRECTORY_GOOGLE_CLIENT_SECRET: " " })).toEqual(["microsoft"]);
  });

  it("needs one organization's own Microsoft directory, not any of them", () => {
    for (const tenant of ["", "common", "Organizations", "consumers", "a/b", "x?y=1"]) {
      expect(enabledDirectoryProviders({ ...ENV, DIRECTORY_MICROSOFT_TENANT_ID: tenant }), tenant).toEqual(["google"]);
    }
    expect(enabledDirectoryProviders({ ...ENV, DIRECTORY_MICROSOFT_TENANT_ID: "contoso.onmicrosoft.com" })).toContain("microsoft");
  });
});

describe("asking for access", () => {
  const ask = { state: "the-state", challenge: "the-challenge", redirectUri: "https://t.test/cb" };

  it("asks Microsoft only to read staff profiles, in the organization's own directory", () => {
    const url = new URL(authorizeUrl(ms, ask));
    expect(url.origin + url.pathname).toBe(`https://login.microsoftonline.com/${ENV.DIRECTORY_MICROSOFT_TENANT_ID}/oauth2/v2.0/authorize`);
    // offline_access is what lets the daily check run; it opens nothing else.
    expect(url.searchParams.get("scope")).toBe(`${GRAPH} offline_access`);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ state: "the-state", code_challenge: "the-challenge", code_challenge_method: "S256", response_type: "code", redirect_uri: "https://t.test/cb", client_id: "ms-id" });
    expect(url.href).not.toContain("ms-secret");
  });

  it("asks Google only to read staff profiles, without adding earlier permissions", () => {
    const url = new URL(authorizeUrl(google, ask));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("scope")).toBe(ADMIN);
    expect(url.searchParams.get("include_granted_scopes")).toBe("false");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.href).not.toContain("g-secret");
  });
});

describe("swapping the code for access", () => {
  it("sends the verifier and secret in the body, never the address", async () => {
    const fetcher = answer({ access_token: "at", refresh_token: "rt", scope: GRAPH });
    expect(await exchangeCode(ms, swap, fetcher)).toEqual({ ok: true, accessToken: "at", refreshToken: "rt" });
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe(`https://login.microsoftonline.com/${ENV.DIRECTORY_MICROSOFT_TENANT_ID}/oauth2/v2.0/token`);
    expect(init).toMatchObject({ method: "POST", redirect: "error" });
    expect(Object.fromEntries(init!.body as URLSearchParams)).toMatchObject({ grant_type: "authorization_code", code: "the-code", code_verifier: "the-verifier", client_secret: "ms-secret" });
  });

  it.each([
    ["the exact Microsoft permission, short form", ms, "User.Read.All", true],
    ["Microsoft's basic sign-in permission beside it, which is part of it", ms, `User.Read ${GRAPH} openid profile email`, true],
    ["a wider Microsoft permission", ms, `${GRAPH} https://graph.microsoft.com/Directory.ReadWrite.All`, "wider"],
    ["mail as well", ms, "User.Read.All Mail.Read", "wider"],
    ["only basic Microsoft access", ms, "User.Read", "missing"],
    ["another service's permission with the same name", ms, "https://evil.example/User.Read.All", "wider"],
    ["the exact Google permission", google, ADMIN, true],
    ["Google write access", google, `${ADMIN} https://www.googleapis.com/auth/admin.directory.user`, "wider"],
    ["the Google box left unticked", google, "", "missing"],
  ] as const)("%s", async (_label, settings, scope, expected) => {
    const result = await exchangeCode(settings, swap, answer({ access_token: "at", refresh_token: "rt", scope }));
    expect(result).toEqual(expected === true ? { ok: true, accessToken: "at", refreshToken: "rt" } : { ok: false, reason: expected });
  });

  it("refuses an answer with no lasting key, or that doesn't say what was granted", async () => {
    expect(await exchangeCode(ms, swap, answer({ access_token: "at", scope: GRAPH }))).toEqual({ ok: false, reason: "failed" });
    expect(await exchangeCode(ms, swap, answer({ access_token: "at", refresh_token: "rt" }))).toEqual({ ok: false, reason: "missing" });
  });

  it("gives a plain failure for refusals and network errors, without the provider's words", async () => {
    expect(await exchangeCode(ms, swap, answer({ error: "invalid_grant", error_description: "secret detail" }, 400))).toEqual({ ok: false, reason: "failed" });
    const down = vi.fn<typeof fetch>(async () => {
      throw new Error("ms-secret leaked");
    });
    expect(await exchangeCode(ms, swap, down)).toEqual({ ok: false, reason: "failed" });
    expect(await exchangeCode(ms, swap, vi.fn<typeof fetch>(async () => new Response("<html>")))).toEqual({ ok: false, reason: "failed" });
  });
});

describe("checking the directory can be read", () => {
  it("knows a Microsoft directory by the one it was set up for", async () => {
    const fetcher = answer({ value: [{ id: "u1" }] });
    expect(await readDirectoryId(ms, "at", fetcher)).toEqual({ ok: true, id: ENV.DIRECTORY_MICROSOFT_TENANT_ID });
    expect(new URL(String(fetcher.mock.calls[0][0])).hostname).toBe("graph.microsoft.com");
    expect(new Headers(fetcher.mock.calls[0][1]!.headers).get("authorization")).toBe("Bearer at");
  });

  it("reads Google's own id for the organization, with the administrator's view", async () => {
    const fetcher = answer({ users: [{ customerId: "C03az79cb" }] });
    expect(await readDirectoryId(google, "at", fetcher)).toEqual({ ok: true, id: "C03az79cb" });
    const url = new URL(String(fetcher.mock.calls[0][0]));
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ customer: "my_customer", viewType: "admin_view", maxResults: "1" });
  });

  it("says when the account isn't an administrator, or has no staff directory", async () => {
    expect(await readDirectoryId(google, "at", answer({}, 403))).toEqual({ ok: false, reason: "not-admin" });
    expect(await readDirectoryId(ms, "at", answer({}, 403))).toEqual({ ok: false, reason: "not-admin" });
    expect(await readDirectoryId(google, "at", answer({}, 400))).toEqual({ ok: false, reason: "failed" });
    expect(await readDirectoryId(google, "at", answer({ users: [] }))).toEqual({ ok: false, reason: "failed" });
  });
});

describe("ending access at the provider", () => {
  it("tells Google to drop the key, and never throws", async () => {
    const fetcher = answer({});
    await revokeAccess("google", "rt", fetcher);
    expect(fetcher.mock.calls[0][0]).toBe("https://oauth2.googleapis.com/revoke");
    expect(String(fetcher.mock.calls[0][1]!.body)).toBe("token=rt");
    await revokeAccess("google", "rt", vi.fn<typeof fetch>(async () => Promise.reject(new Error("down"))));
  });

  it("does nothing for Microsoft, which has no such call for one app", async () => {
    const fetcher = answer({});
    await revokeAccess("microsoft", "rt", fetcher);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
