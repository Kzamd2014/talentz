/**
 * Access codes are rate-limited per network address, on top of codes being
 * far too many to guess (src/lib/invites/code.ts):
 * - Wrong codes: 10 in 15 minutes.
 * - Any code at all: 60 in 15 minutes. Whoever holds a card can see whether
 *   it was used (the survey opens, or says it was answered), and the
 *   practitioner had every card in their hands; this keeps anyone from
 *   checking a whole stack quickly. A person answering uses about 3, so a
 *   shared tablet in a break room still takes many people in a row.
 * Kept in the database, like the sign-in limits, so the limit holds
 * across serverless instances. The address is stored only as a keyed hash
 * (with the server's secret, so it can't be looked up from a list of
 * addresses), rows are deleted by the daily cleanup once their window has
 * passed, and nothing here touches invites or answers.
 */
import { createHmac } from "node:crypto";
import { and, gt, inArray, like, lt, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { rateLimit } from "@/db/schema";

/** Wrong codes allowed from one address in a window. */
export const MAX_WRONG_CODES = 10;
/** Code look-ups of any kind allowed from one address in a window. */
export const MAX_CODE_LOOKUPS = 60;
export const WRONG_CODE_WINDOW_MS = 15 * 60 * 1000;

const keyFor = (ip: string | undefined, kind: "wrong" | "any" = "wrong") =>
  `access-code${kind === "any" ? "-any" : ""}:${createHmac("sha256", process.env.BETTER_AUTH_SECRET || "talentz-code-tries")
    .update(ip ?? "unknown")
    .digest("hex")
    .slice(0, 32)}`;

/** Delete code look-up counts whose window has passed. Run by the daily cleanup. */
export async function pruneCodeTries(db: Db, now = Date.now()): Promise<number> {
  const gone = await db
    .delete(rateLimit)
    .where(and(like(rateLimit.key, "access-code%"), lt(rateLimit.lastRequest, now - WRONG_CODE_WINDOW_MS)))
    .returning({ key: rateLimit.key });
  return gone.length;
}

/** Whether this address has used up its wrong tries for now. */
export async function codeEntryBlocked(db: Db, ip: string | undefined, now = Date.now()): Promise<boolean> {
  if (process.env.AUTH_RATE_LIMIT === "off") return false;
  const rows = await db
    .select({ key: rateLimit.key, count: rateLimit.count })
    .from(rateLimit)
    .where(and(inArray(rateLimit.key, [keyFor(ip), keyFor(ip, "any")]), gt(rateLimit.lastRequest, now - WRONG_CODE_WINDOW_MS)));
  const used = (kind: "wrong" | "any") => rows.find((r) => r.key === keyFor(ip, kind))?.count ?? 0;
  return used("wrong") >= MAX_WRONG_CODES || used("any") >= MAX_CODE_LOOKUPS;
}

/** Count one look-up of a code, and whether it was wrong. */
export async function recordCodeTry(db: Db, ip: string | undefined, wrong: boolean, now = Date.now()): Promise<void> {
  await bump(db, keyFor(ip, "any"), now);
  if (wrong) await bump(db, keyFor(ip), now);
}

/** Count one wrong code. */
export async function recordWrongCode(db: Db, ip: string | undefined, now = Date.now()): Promise<void> {
  await bump(db, keyFor(ip), now);
}

/** A window starts at the first try after the last one ended. */
async function bump(db: Db, key: string, now: number): Promise<void> {
  await db
    .insert(rateLimit)
    .values({ id: key, key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`case when ${rateLimit.lastRequest} > ${now - WRONG_CODE_WINDOW_MS} then ${rateLimit.count} + 1 else 1 end`,
        lastRequest: now,
      },
    });
}
