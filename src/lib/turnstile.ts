/**
 * Optional Cloudflare Turnstile check on the email sign-in form, so scripts
 * can't use the form to flood strangers with sign-in emails (and use up the
 * install's email allowance). It's usually invisible to real people.
 *
 * On only when both keys are set; the public demo sets them. Self-hosted
 * installs can leave them empty and need no Cloudflare account.
 */

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
/** Ties a token to this form, so a token made for another page can't be reused here. */
export const TURNSTILE_SIGN_IN_ACTION = "sign-in";

type Env = Record<string, string | undefined>;

const value = (env: Env, name: string) => {
  const raw = (env[name] ?? "").trim().replace(/^["']|["']$/g, "");
  return raw || undefined;
};

/** The public site key to show the check with, or undefined when the check is off. */
export function turnstileSiteKey(env: Env = process.env): string | undefined {
  const siteKey = value(env, "TURNSTILE_SITE_KEY");
  return siteKey && value(env, "TURNSTILE_SECRET_KEY") ? siteKey : undefined;
}

/**
 * Ask Cloudflare whether the form's token is genuine. Passes when the check
 * is off. Fails closed when it's on: no token, a reused or expired one, or no
 * answer from Cloudflare means no email is sent.
 */
export async function verifyTurnstile(
  token: string | null | undefined,
  remoteIp?: string,
  env: Env = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  if (!turnstileSiteKey(env)) return true;
  if (!token || token.length > 2048) return false;
  const body = new URLSearchParams({ secret: value(env, "TURNSTILE_SECRET_KEY")!, response: token });
  if (remoteIp) body.set("remoteip", remoteIp);
  try {
    const response = await fetchImpl(VERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return false;
    const result = (await response.json()) as { success?: boolean; action?: string };
    return result.success === true && (result.action === undefined || result.action === TURNSTILE_SIGN_IN_ACTION);
  } catch (error) {
    console.error("Could not reach Cloudflare Turnstile", error);
    return false;
  }
}

/** The visitor's address as the proxy in front of the app reports it (optional for Turnstile). */
export function clientIp(requestHeaders: Headers): string | undefined {
  const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || requestHeaders.get("x-real-ip")?.trim() || undefined;
}
