/**
 * Talking to an organization's sign-in service with OpenID Connect: the
 * authorization code flow with PKCE, a one-time state and a nonce. The library
 * (openid-client) checks the reply's signature, issuer, audience, times and
 * nonce; this file decides where requests may go and which claims are kept.
 */
import * as client from "openid-client";
import { allowedUrl, allowPrivate, serviceFetch } from "./fetch";

/** What Talentz knows about one organization's service. */
export type Service = { orgId: string; version: string; issuer: string; clientId: string; clientSecret: string };
/** What it said about the person. Nothing else it sends is kept. */
export type Claims = { issuer: string; subject: string; email: unknown; emailVerified: unknown; hostedDomain: unknown; guest: boolean };

const SCOPE = "openid email";
/** Microsoft addresses shared by every organization: they would let any tenant in. */
const SHARED_MICROSOFT = /^\/(common|organizations|consumers|9188040d-6c67-4c5b-b112-36a304b66dad)(\/|$)/i;

export type IssuerCheck = { ok: true; issuer: string } | { ok: false; reason: "invalid" | "shared" };

/** The service's address as typed, tidied, or why it can't be used. */
export function cleanIssuer(raw: unknown, open = allowPrivate()): IssuerCheck {
  const text = typeof raw === "string" ? raw.trim().replace(/\/\.well-known\/openid-configuration\/?$/, "") : "";
  if (!text || text.length > 500 || !URL.canParse(text)) return { ok: false, reason: "invalid" };
  const url = new URL(text);
  if (!allowedUrl(url, open) || url.search || url.hash) return { ok: false, reason: "invalid" };
  if (/^login\.(microsoftonline\.(com|us)|partner\.microsoftonline\.cn)$/.test(url.hostname) && (url.pathname === "/" || SHARED_MICROSOFT.test(url.pathname))) {
    return { ok: false, reason: "shared" };
  }
  // Kept as typed (a final slash can be part of the name the service gives itself).
  return { ok: true, issuer: url.pathname === "/" && !text.endsWith("/") ? url.origin : url.href };
}

const known = new Map<string, { config: client.Configuration; until: number }>();
const KEEP = 10 * 60_000;

/** Read the service's own description of itself, kept for ten minutes. */
async function configure(service: Service): Promise<client.Configuration> {
  const key = `${service.orgId}:${service.version}`;
  const hit = known.get(key);
  if (hit && hit.until > Date.now()) return hit.config;

  const secret = service.clientSecret;
  // Most services take the secret either way; use the one this service lists.
  const auth: client.ClientAuth = (as, ...rest) => {
    const ways = as.token_endpoint_auth_methods_supported;
    return (ways?.includes("client_secret_post") ? client.ClientSecretPost(secret) : client.ClientSecretBasic(secret))(as, ...rest);
  };
  const config = await client.discovery(new URL(service.issuer), service.clientId, undefined, auth, {
    [client.customFetch]: (url, options) => serviceFetch(url, options),
    timeout: 10,
    // Also check the signature on the reply that comes straight from the service.
    execute: [client.enableNonRepudiationChecks, ...(allowPrivate() ? [client.allowInsecureRequests] : [])],
  });
  const { authorization_endpoint: start, issuer } = config.serverMetadata();
  // Microsoft's shared addresses describe themselves this way, however the address was written.
  if (/[{}]|%7b/i.test(issuer)) throw new Error("Shared by every organization");
  // The browser is sent here, so it must be an ordinary web address.
  if (!start || !URL.canParse(start) || !allowedUrl(new URL(start))) throw new Error("No usable sign-in address");
  if (known.size >= 200) known.clear();
  known.set(key, { config, until: Date.now() + KEEP });
  return config;
}

export type Attempt = { state: string; nonce: string; verifier: string };

/** Where to send the browser, and what to remember until it comes back. */
export async function startAtService(service: Service, redirectUri: string, email?: string): Promise<{ url: string; attempt: Attempt }> {
  const config = await configure(service);
  const attempt = { state: client.randomState(), nonce: client.randomNonce(), verifier: client.randomPKCECodeVerifier() };
  const url = client.buildAuthorizationUrl(config, {
    redirect_uri: redirectUri,
    scope: SCOPE,
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: await client.calculatePKCECodeChallenge(attempt.verifier),
    code_challenge_method: "S256",
    ...(email ? { login_hint: email } : {}),
  });
  return { url: url.href, attempt };
}

/** Swap the code the browser brought back for what the service says about the person. Throws when anything doesn't match. */
export async function finishAtService(service: Service, returned: URL, attempt: Attempt): Promise<Claims> {
  const config = await configure(service);
  const tokens = await client.authorizationCodeGrant(config, returned, {
    expectedState: attempt.state,
    expectedNonce: attempt.nonce,
    pkceCodeVerifier: attempt.verifier,
    idTokenExpected: true,
  });
  const claims = tokens.claims();
  if (!claims) throw new Error("No ID token");
  return {
    issuer: claims.iss,
    subject: claims.sub,
    email: claims.email,
    emailVerified: claims.email_verified,
    hostedDomain: claims.hd,
    // Microsoft's optional claims for a guest, and for an address its tenant hasn't verified.
    guest: claims.acct === 1 || claims.acct === "1" || claims.xms_edov === false || claims.xms_edov === 0 || claims.xms_edov === "0" || claims.xms_edov === "false",
  };
}
