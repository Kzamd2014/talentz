/**
 * Talking to Microsoft 365 and Google Workspace about an organization's staff
 * directory (Release 6). Read-only: one permission each, to read staff
 * profiles. Separate from "Sign in with Google or Microsoft": its own keys,
 * so a problem with one can't break the other.
 *
 * Errors here are short reasons of our own. What a provider sends back is
 * never passed on, logged or shown, because it can hold keys or staff details.
 */

export const DIRECTORY_PROVIDERS = ["microsoft", "google"] as const;
export type DirectoryProvider = (typeof DIRECTORY_PROVIDERS)[number];

export const DIRECTORY_LABELS: Record<DirectoryProvider, string> = {
  microsoft: "Microsoft 365",
  google: "Google Workspace",
};

export const isDirectoryProvider = (value: unknown): value is DirectoryProvider =>
  typeof value === "string" && (DIRECTORY_PROVIDERS as readonly string[]).includes(value);

export const GRAPH = "https://graph.microsoft.com/";

export type DirectorySettings = {
  provider: DirectoryProvider;
  clientId: string;
  clientSecret: string;
  authorizeEndpoint: string;
  tokenEndpoint: string;
  /** What is asked for. */
  scope: string;
  /** The one permission that must be granted. */
  needed: string;
  /** Others that may come back beside it and open nothing more. */
  harmless: string[];
  /** Microsoft only: the one directory this Talentz is registered in. */
  tenant?: string;
};

type Env = Record<string, string | undefined>;

const value = (env: Env, name: string) => (env[name] ?? "").trim().replace(/^["']|["']$/g, "");

/** One provider's settings, or null when any of its keys is missing. */
export function directorySettings(provider: DirectoryProvider, env: Env = process.env): DirectorySettings | null {
  const prefix = `DIRECTORY_${provider.toUpperCase()}`;
  const clientId = value(env, `${prefix}_CLIENT_ID`);
  const clientSecret = value(env, `${prefix}_CLIENT_SECRET`);
  if (!clientId || !clientSecret) return null;
  if (provider === "google") {
    const needed = "https://www.googleapis.com/auth/admin.directory.user.readonly";
    return {
      provider,
      clientId,
      clientSecret,
      authorizeEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenEndpoint: "https://oauth2.googleapis.com/token",
      scope: needed,
      needed,
      harmless: [],
    };
  }
  // The organization's own directory: "common" and the like would let any Microsoft account in.
  const tenant = value(env, "DIRECTORY_MICROSOFT_TENANT_ID").toLowerCase();
  if (!/^[a-z0-9][a-z0-9.-]*$/.test(tenant) || ["common", "organizations", "consumers"].includes(tenant)) return null;
  const needed = `${GRAPH}User.Read.All`;
  return {
    provider,
    clientId,
    clientSecret,
    authorizeEndpoint: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
    tokenEndpoint: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
    scope: `${needed} offline_access`,
    needed,
    // User.Read (your own profile) is on every new Microsoft app and is part of User.Read.All.
    harmless: [`${GRAPH}User.Read`, "offline_access", "openid", "profile", "email"],
    tenant,
  };
}

export function enabledDirectoryProviders(env: Env = process.env): DirectoryProvider[] {
  return DIRECTORY_PROVIDERS.filter((p) => directorySettings(p, env));
}

/** Where to send the owner to approve access. */
export function authorizeUrl(settings: DirectorySettings, ask: { state: string; challenge: string; redirectUri: string }): string {
  const url = new URL(settings.authorizeEndpoint);
  url.search = new URLSearchParams({
    client_id: settings.clientId,
    response_type: "code",
    redirect_uri: ask.redirectUri,
    scope: settings.scope,
    state: ask.state,
    code_challenge: ask.challenge,
    code_challenge_method: "S256",
    ...(settings.provider === "google"
      ? // A lasting key, asked for again each time so reconnecting gets a new one.
        { access_type: "offline", prompt: "consent select_account", include_granted_scopes: "false" }
      : { prompt: "select_account", response_mode: "query" }),
  }).toString();
  return url.href;
}

/** Microsoft may shorten its own permissions to "User.Read.All". Anything else must match in full. */
export function checkGrant(settings: DirectorySettings, granted: unknown): "ok" | "wider" | "missing" {
  const scopes = (typeof granted === "string" ? granted : "").split(/\s+/).filter(Boolean);
  const full = scopes.map((s) => (settings.provider === "microsoft" && /^[A-Z][A-Za-z.]*$/.test(s) ? GRAPH + s : s));
  if (full.some((s) => s !== settings.needed && !settings.harmless.includes(s))) return "wider";
  return full.includes(settings.needed) ? "ok" : "missing";
}

const TIMEOUT = 15_000;

/** A JSON answer, or null for anything that isn't one. Never throws. */
export async function getJson(fetcher: typeof fetch, url: string, init: RequestInit): Promise<{ status: number; body: Record<string, unknown> | null }> {
  try {
    const res = await fetcher(url, { ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT) });
    const body: unknown = await res.json().catch(() => null);
    return { status: res.status, body: body && typeof body === "object" ? (body as Record<string, unknown>) : null };
  } catch {
    return { status: 0, body: null };
  }
}

export type ExchangeResult = { ok: true; accessToken: string; refreshToken: string } | { ok: false; reason: "failed" | "wider" | "missing" };

/** Swap the one-time code for a key, and check it opens exactly what was asked for. */
export async function exchangeCode(
  settings: DirectorySettings,
  input: { code: string; verifier: string; redirectUri: string },
  fetcher: typeof fetch = fetch,
): Promise<ExchangeResult> {
  const { status, body } = await getJson(fetcher, settings.tokenEndpoint, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: input.code,
      redirect_uri: input.redirectUri,
      client_id: settings.clientId,
      client_secret: settings.clientSecret,
      code_verifier: input.verifier,
    }),
  });
  if (status !== 200 || typeof body?.access_token !== "string") return { ok: false, reason: "failed" };
  const grant = checkGrant(settings, body.scope);
  if (grant !== "ok") return { ok: false, reason: grant };
  if (typeof body.refresh_token !== "string") return { ok: false, reason: "failed" };
  return { ok: true, accessToken: body.access_token, refreshToken: body.refresh_token };
}

/** Check the directory opens with this key, and which organization's it is. Reads one entry and keeps none of it. */
export async function readDirectoryId(
  settings: DirectorySettings,
  accessToken: string,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; id: string } | { ok: false; reason: "failed" | "not-admin" }> {
  const url =
    settings.provider === "microsoft"
      ? `${GRAPH}v1.0/users?$top=1&$select=id`
      : // The administrator's view: the public one leaves out people who don't share their contact details.
        "https://admin.googleapis.com/admin/directory/v1/users?customer=my_customer&viewType=admin_view&maxResults=1&fields=users(customerId)";
  const { status, body } = await getJson(fetcher, url, { headers: { authorization: `Bearer ${accessToken}` } });
  if (status === 403) return { ok: false, reason: "not-admin" };
  if (status !== 200) return { ok: false, reason: "failed" };
  if (settings.provider === "microsoft") return Array.isArray(body?.value) ? { ok: true, id: settings.tenant! } : { ok: false, reason: "failed" };
  const id = Array.isArray(body?.users) ? (body.users[0] as { customerId?: unknown } | undefined)?.customerId : null;
  return typeof id === "string" && id ? { ok: true, id } : { ok: false, reason: "failed" };
}

/**
 * Ask the provider to end the key, as well as deleting it here. Best effort.
 * Microsoft has no call that ends one app's key, so its administrators
 * remove the approval themselves.
 */
export async function revokeAccess(provider: DirectoryProvider, refreshToken: string, fetcher: typeof fetch = fetch): Promise<void> {
  if (provider !== "google") return;
  await getJson(fetcher, "https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token: refreshToken }) });
}
