/** Access code look-up limits against a real Postgres (skipped without DATABASE_URL). */
import { like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { rateLimit } from "@/db/schema";
import { codeEntryBlocked, MAX_WRONG_CODES, pruneCodeTries, recordCodeTry, WRONG_CODE_WINDOW_MS } from "./code-attempts";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("access code look-up limits (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const ip = `203.0.113.${Math.floor(Math.random() * 250)}`;
  afterAll(async () => {
    if (hasDb) await client.end();
  });

  it("blocks an address after too many wrong codes, never stores the address itself, and forgets it once the window passes", async () => {
    const saved = process.env.AUTH_RATE_LIMIT;
    delete process.env.AUTH_RATE_LIMIT;
    try {
      const t = Date.now() - WRONG_CODE_WINDOW_MS + 60_000;
      for (let i = 0; i < MAX_WRONG_CODES; i++) await recordCodeTry(db, ip, true, t);
      expect(await codeEntryBlocked(db, ip, t)).toBe(true);
      const rows = await db.select({ key: rateLimit.key }).from(rateLimit).where(like(rateLimit.key, "access-code%"));
      expect(rows.some((r) => r.key.includes(ip))).toBe(false);
      expect(await pruneCodeTries(db, t + WRONG_CODE_WINDOW_MS + 1)).toBeGreaterThanOrEqual(2);
      expect(await codeEntryBlocked(db, ip, t)).toBe(false);
    } finally {
      if (saved !== undefined) process.env.AUTH_RATE_LIMIT = saved;
    }
  });
});
