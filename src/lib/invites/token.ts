import { createHash, randomBytes } from "node:crypto";
import { appUrl } from "@/lib/app-url";

/** A new private-link token: 32 random bytes, URL-safe. Never stored. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** What the database keeps instead of the token. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Tokens are exactly 43 URL-safe characters; anything else is not a link we made. */
export function looksLikeToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function surveyUrl(token: string): string {
  return `${appUrl()}/s/${token}`;
}

/** The link a colleague follows to join an organization. */
export function colleagueInviteUrl(token: string): string {
  return `${appUrl()}/join/${token}`;
}

/** The link to a person's own development plan. */
export function planUrl(token: string): string {
  return `${appUrl()}/p/${token}`;
}

/** A read-only report link for leaders. */
export function reportShareUrl(token: string): string {
  return `${appUrl()}/r/${token}`;
}

/** A read-only link to the impact figures, for leaders. */
export function impactShareUrl(token: string): string {
  return `${appUrl()}/i/${token}`;
}

/** The person's own 360 feedback page. */
export function feedbackUrl(token: string): string {
  return `${appUrl()}/f/${token}`;
}
