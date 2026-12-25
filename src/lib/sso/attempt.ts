/**
 * What the browser carries while a person is away at their sign-in service: an
 * encrypted, short-lived cookie. It ties the return to the browser that left,
 * so nobody can be signed in with a link someone else prepared.
 */
import { decryptSecret, encryptSecret } from "@/lib/ai/crypto";
import { appUrl } from "@/lib/app-url";
import type { Attempt } from "./oidc";

export const ATTEMPT_MINUTES = 10;
export const ATTEMPT_PATH = "/sign-in/company";
/** The __Host- and __Secure- prefixes need https, so plain http (local use) goes without. */
export const attemptCookieName = () => (appUrl().startsWith("https:") ? "__Secure-talentz.company" : "talentz.company");

export const returnPath = (orgId: string) => `${ATTEMPT_PATH}/return/${orgId}`;
/** Each organization has its own return address, so one service's reply can't be passed off as another's. */
export const returnUrl = (orgId: string) => `${appUrl()}${returnPath(orgId)}`;

export type Waiting = Attempt & {
  orgId: string;
  version: string;
  /** Set for an owner's trial: only this person can finish it, and it signs nobody in. */
  trialBy?: string;
};

const PURPOSE = "company-sign-in";

export function packAttempt(waiting: Waiting, now = Date.now()): string {
  return encryptSecret(JSON.stringify({ ...waiting, purpose: PURPOSE, until: now + ATTEMPT_MINUTES * 60_000 }));
}

export function readAttempt(cookie: string | undefined, now = Date.now()): Waiting | null {
  const text = cookie && cookie.length < 4096 ? decryptSecret(cookie) : null;
  if (!text) return null;
  try {
    const kept = JSON.parse(text) as Waiting & { purpose?: string; until?: number };
    if (kept.purpose !== PURPOSE || !(typeof kept.until === "number" && now < kept.until)) return null;
    if (![kept.state, kept.nonce, kept.verifier, kept.orgId, kept.version].every((v) => typeof v === "string" && v)) return null;
    return { state: kept.state, nonce: kept.nonce, verifier: kept.verifier, orgId: kept.orgId, version: kept.version, trialBy: kept.trialBy };
  } catch {
    return null;
  }
}

export const attemptCookie = (value: string) => ({
  name: attemptCookieName(),
  value,
  httpOnly: true,
  sameSite: "lax" as const,
  secure: appUrl().startsWith("https:"),
  path: ATTEMPT_PATH,
  maxAge: value ? ATTEMPT_MINUTES * 60 : 0,
});
