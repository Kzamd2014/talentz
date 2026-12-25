/**
 * Encryption for secrets stored in the database (the organization's AI key).
 * AES-256-GCM with a key derived from BETTER_AUTH_SECRET, so no new setting is
 * needed. If that secret changes, saved keys can't be read and must be
 * entered again in Settings.
 */
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

const VERSION = "v1";
const DEV_SECRET = "talentz-development-only-secret";

function secret(): string {
  const value = process.env.BETTER_AUTH_SECRET;
  if (value) return value;
  if (process.env.NODE_ENV === "production") {
    throw new Error("BETTER_AUTH_SECRET must be set to store AI keys. See .env.example.");
  }
  return DEV_SECRET;
}

function key(from = secret()): Buffer {
  return Buffer.from(hkdfSync("sha256", from, "talentz", "talentz-ai-key", 32));
}

/** A keyed fingerprint: the same text gives the same one, and nobody without the secret can test a guess. */
export function sealText(text: string): string {
  return createHmac("sha256", Buffer.from(hkdfSync("sha256", secret(), "talentz", "talentz-fingerprint", 32))).update(text).digest("base64url");
}

/** Encrypt a short secret. The result is safe to store as text. */
export function encryptSecret(plain: string, from?: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(from), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), tag.toString("base64url"), body.toString("base64url")].join(".");
}

/** Decrypt a value from encryptSecret, or return null if it can't be read. */
export function decryptSecret(stored: string, from?: string): string | null {
  const [version, iv, tag, body] = stored.split(".");
  if (version !== VERSION || !iv || !tag || body === undefined) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(from), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
