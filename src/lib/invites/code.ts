/**
 * Access codes (Release 5): a private link in a form a person can type, for
 * people without email. One code is one invite: one person, one submission.
 *
 * - 10 characters from 32 that are hard to mix up (no 0, 1, I or O): 50 bits,
 *   far too many to guess, and wrong tries are rate-limited as well
 *   (src/lib/data/code-attempts.ts).
 * - Only a hash is stored, as with links. Codes are shown once, to print.
 * - Shown as two groups of 5 ("K7MQ2-XR4TB"); spaces, dashes and lower case
 *   are fine when typing.
 */
import { randomInt } from "node:crypto";
import { appUrl } from "@/lib/app-url";
import { hashToken, looksLikeToken } from "./token";

export const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const CODE_LENGTH = 10;

/** A new code, formatted for printing. Never stored. */
export function newCode(): string {
  let raw = "";
  for (let i = 0; i < CODE_LENGTH; i++) raw += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return formatCode(raw);
}

/** The code's characters only, upper case, or null if it can't be a code we made. */
export function normalizeCode(value: string): string | null {
  if (value.length > 40) return null;
  const raw = value.toUpperCase().replace(/[\s-]/g, "");
  if (raw.length !== CODE_LENGTH) return null;
  for (const c of raw) if (!CODE_ALPHABET.includes(c)) return null;
  return raw;
}

export const looksLikeCode = (value: string) => normalizeCode(value) !== null;

export function formatCode(raw: string): string {
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

/** What the database keeps instead of the code. Kept apart from link hashes by a prefix. */
export function hashCode(value: string): string | null {
  const raw = normalizeCode(value);
  return raw ? hashToken(`code:${raw}`) : null;
}

/** The short page where a person types their code. */
export function codeEntryUrl(): string {
  return `${appUrl()}/code`;
}

/** Opens the survey straight away (for a QR code). */
export function codeSurveyUrl(code: string): string {
  return `${appUrl()}/s/${formatCode(normalizeCode(code)!)}`;
}

/**
 * The stored hash for what a respondent brings: a private link's token, or an
 * access code. Null if it is neither.
 */
export function linkHash(value: string): string | null {
  if (looksLikeToken(value)) return hashToken(value);
  return hashCode(value);
}
