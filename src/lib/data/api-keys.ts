/**
 * Organization API keys for the open API (Release 4, task 2; docs/api.md).
 *
 * - A key is "tz_" and 43 random URL-safe characters, shown once. Only its
 *   scrypt hash is stored, with its first characters so owners can tell keys apart.
 * - Owners create and revoke keys; each is read-only or read and write.
 * - Every call is rate-limited per key and written to the activity record.
 * - The demo site never accepts or creates keys.
 */
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { activity, apiKey, organization, user } from "@/db/schema";
import { isDemo } from "@/lib/demo";
import { scrypt } from "node:crypto";
import { promisify } from "node:util";
import { newToken } from "@/lib/invites/token";
import { type Actor, recordActivity } from "./activity";

export const API_KEY_PREFIX = "tz_";
export const API_RATE_LIMIT = 120; // calls per key per minute
export const MAX_KEYS = 20;
export const MAX_KEY_NAME = 60;

export type ApiScope = "read" | "read_write";
export type ApiKeySummary = { id: string; name: string; prefix: string; scope: ApiScope; createdAt: Date; lastUsedAt: Date | null; revokedAt: Date | null };

const scryptAsync = promisify(scrypt) as (password: string, salt: string, keylen: number, options: { N: number }) => Promise<Buffer>;

/**
 * What the database keeps instead of a key. Keys are 256 random bits, so a
 * fixed salt is safe and lets a key be looked up by its hash; scrypt makes
 * guessing from a leaked hash slow all the same. It runs off the main thread
 * (async), so calls with made-up keys can't stall the server for everyone
 * before any rate limit applies (security review, Release 4).
 */
export const hashApiKey = async (key: string) => (await scryptAsync(key, "talentz-api-key-v1", 32, { N: 4096 })).toString("hex");

export const looksLikeApiKey = (value: string) => /^tz_[A-Za-z0-9_-]{43}$/.test(value);

async function isOwner(db: Db, orgId: string, userId: string) {
  const [me] = await db
    .select({ role: user.organizationRole })
    .from(user)
    .where(and(eq(user.id, userId), eq(user.organizationId, orgId)));
  return me?.role === "owner";
}

export type CreateKeyResult = { ok: true; key: string; id: string } | { ok: false; reason: "not-owner" | "demo" | "too-many" };

export async function createApiKey(db: Db, actor: Actor, input: { name: string; scope: ApiScope }): Promise<CreateKeyResult> {
  if (isDemo()) return { ok: false, reason: "demo" };
  if (!(await isOwner(db, actor.orgId, actor.userId))) return { ok: false, reason: "not-owner" };
  const live = await db
    .select({ id: apiKey.id })
    .from(apiKey)
    .where(and(eq(apiKey.orgId, actor.orgId), isNull(apiKey.revokedAt)));
  if (live.length >= MAX_KEYS) return { ok: false, reason: "too-many" };
  const key = API_KEY_PREFIX + newToken();
  const [row] = await db
    .insert(apiKey)
    .values({ orgId: actor.orgId, name: input.name, scope: input.scope, keyHash: await hashApiKey(key), prefix: key.slice(0, 10), createdBy: actor.userId })
    .returning({ id: apiKey.id });
  await recordActivity(db, actor, "api_key_created", { text: input.name });
  return { ok: true, key, id: row.id };
}

export async function listApiKeys(db: Db, orgId: string): Promise<ApiKeySummary[]> {
  return db
    .select({
      id: apiKey.id,
      name: apiKey.name,
      prefix: apiKey.prefix,
      scope: apiKey.scope,
      createdAt: apiKey.createdAt,
      lastUsedAt: apiKey.lastUsedAt,
      revokedAt: apiKey.revokedAt,
    })
    .from(apiKey)
    .where(eq(apiKey.orgId, orgId))
    .orderBy(sql`${apiKey.revokedAt} is not null`, desc(apiKey.createdAt));
}

export async function revokeApiKey(db: Db, actor: Actor, keyId: string): Promise<"ok" | "not-owner" | "not-found"> {
  if (!(await isOwner(db, actor.orgId, actor.userId))) return "not-owner";
  const [row] = await db
    .update(apiKey)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKey.id, keyId), eq(apiKey.orgId, actor.orgId), isNull(apiKey.revokedAt)))
    .returning({ name: apiKey.name });
  if (!row) return "not-found";
  await recordActivity(db, actor, "api_key_revoked", { text: row.name });
  return "ok";
}

export type ApiCaller = { keyId: string; orgId: string; name: string; scope: ApiScope; pseudonymous: boolean };
export type AuthResult = { ok: true; caller: ApiCaller } | { ok: false; status: 401 | 403 | 429; error: string };

/**
 * Check the key on a request and count the call. The count and "last used"
 * update in one statement, so the limit holds across server instances.
 */
export async function authenticateApiKey(db: Db, header: string | null, now = new Date()): Promise<AuthResult> {
  if (isDemo()) return { ok: false, status: 403, error: "The API is turned off on the demo site." };
  const key = /^Bearer\s+(\S+)$/i.exec(header ?? "")?.[1] ?? "";
  if (!looksLikeApiKey(key)) return { ok: false, status: 401, error: "Send a valid API key as: Authorization: Bearer tz_..." };
  const windowStart = new Date(now.getTime() - 60_000).toISOString();
  const fresh = sql`${apiKey.windowStartedAt} is null or ${apiKey.windowStartedAt} <= ${windowStart}::timestamptz`;
  const [row] = await db
    .update(apiKey)
    .set({
      lastUsedAt: now,
      windowStartedAt: sql`case when ${fresh} then ${now.toISOString()}::timestamptz else ${apiKey.windowStartedAt} end`,
      windowCount: sql`case when ${fresh} then 1 else ${apiKey.windowCount} + 1 end`,
    })
    .where(and(eq(apiKey.keyHash, await hashApiKey(key)), isNull(apiKey.revokedAt)))
    .returning({ id: apiKey.id, orgId: apiKey.orgId, name: apiKey.name, scope: apiKey.scope, count: apiKey.windowCount });
  if (!row) return { ok: false, status: 401, error: "This API key is not valid or was revoked." };
  if (row.count > API_RATE_LIMIT) return { ok: false, status: 429, error: `Too many calls. Each key may make ${API_RATE_LIMIT} calls a minute.` };
  const [org] = await db.select({ pseudonymous: organization.pseudonymous }).from(organization).where(eq(organization.id, row.orgId));
  return { ok: true, caller: { keyId: row.id, orgId: row.orgId, name: row.name, scope: row.scope, pseudonymous: org?.pseudonymous ?? false } };
}

/** Note an API call in the activity record: the key's name, the method and the path. Best effort. */
export async function recordApiCall(db: Db, caller: ApiCaller, what: string) {
  try {
    await db.insert(activity).values({
      organizationId: caller.orgId,
      userId: null,
      actorEmail: `API key "${caller.name}"`,
      action: "api_called",
      subject: what.slice(0, 200),
    });
  } catch (error) {
    console.error("Could not record API call", error instanceof Error ? error.message : error);
  }
}
