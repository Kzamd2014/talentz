/**
 * Access codes for people without email (Release 5, docs/release-5-plan.md).
 * A code is a private link in another form: each one is an invite of kind
 * "code" with no email, and only the code's hash is stored.
 *
 * Privacy rules kept here:
 * - Codes are never tied to a name. The practitioner hands the printed cards
 *   out at random; nothing here records who got which.
 * - The practitioner sees counts only: how many codes there are and how many
 *   were used, never which.
 * - Codes are for team surveys only. A 360's raters must be chosen, so they
 *   always get an email link.
 * - The codes themselves are returned once, when made, for printing.
 */
import { and, count, eq, notLike, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, invite } from "@/db/schema";
import { hashCode, newCode } from "@/lib/invites/code";

/** The most codes made at once: a few sheets of cards. */
export const MAX_CODES_AT_ONCE = 200;
/** The most codes one survey can have, so a runaway loop can't fill the table. */
export const MAX_CODES = 2000;
export const MAX_GROUP = 80;

export type AddCodesResult =
  | { ok: false; reason: "not-found" | "closed" | "feedback-360" | "ongoing" | "too-many" | "bad-count" }
  | { ok: true; codes: string[] };

/**
 * Make `n` new codes, all with the same optional group (for results by group,
 * shown only for groups of 5 or more as usual). They work once the survey is open.
 */
export async function addCodes(db: Db, orgId: string, assessmentId: string, n: number, group?: string | null): Promise<AddCodesResult> {
  if (!Number.isInteger(n) || n < 1 || n > MAX_CODES_AT_ONCE) return { ok: false, reason: "bad-count" };
  const groupTag = group?.trim().slice(0, MAX_GROUP) || null;
  return db.transaction(async (tx) => {
    // Same lock order as issuing links and submitting.
    const [a] = await tx
      .select({ status: assessment.status, kind: assessment.kind, ongoing: assessment.ongoing, closeAt: assessment.closeAt, invitesDeletedAt: assessment.invitesDeletedAt })
      .from(assessment)
      .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)))
      .for("update");
    if (!a) return { ok: false, reason: "not-found" } as const;
    if (a.kind === "feedback_360") return { ok: false, reason: "feedback-360" } as const;
    // The number of codes used would move with each answer.
    if (a.ongoing) return { ok: false, reason: "ongoing" } as const;
    if (a.status === "closed" || a.invitesDeletedAt) return { ok: false, reason: "closed" } as const;
    const [{ have }] = await tx
      .select({ have: count() })
      .from(invite)
      .where(and(eq(invite.assessmentId, assessmentId), isCode));
    if (have + n > MAX_CODES) return { ok: false, reason: "too-many" } as const;

    const codes: string[] = [];
    while (codes.length < n) {
      const batch = Array.from({ length: n - codes.length }, newCode);
      // A clash with any stored hash is astronomically unlikely; skip it if it happens.
      const stored = await tx
        .insert(invite)
        .values(batch.map((code) => ({ assessmentId, kind: "code" as const, email: "", groupTag, tokenHash: hashCode(code)!, sentAt: sql`now()` })))
        .onConflictDoNothing({ target: invite.tokenHash })
        .returning({ tokenHash: invite.tokenHash });
      const kept = new Set(stored.map((s) => s.tokenHash));
      codes.push(...batch.filter((c) => kept.has(hashCode(c)!)));
    }
    return { ok: true, codes } as const;
  });
}

/**
 * Starts the token hash of a row that only remembers that a group had codes, so
 * that withdrawing them doesn't leave the results naming just the groups with
 * answers. No code's hash can start this way, and the retention clean-up leaves
 * "deleted-" rows as they are. Not needed for a draft, which nobody has answered.
 */
export const PAST_GROUP = "deleted-group-";
const isCode = and(eq(invite.kind, "code"), notLike(invite.tokenHash, `${PAST_GROUP}%`));

async function rememberGroups(tx: Pick<Db, "insert">, assessmentId: string, groups: (string | null)[]) {
  const names = [...new Set(groups)].filter((g) => g !== null);
  if (!names.length) return;
  await tx
    .insert(invite)
    .values(names.map((groupTag) => ({ assessmentId, kind: "code" as const, email: "", groupTag, tokenHash: `${PAST_GROUP}${assessmentId}-${groupTag}`, used: true, createdAt: new Date(0) })))
    .onConflictDoNothing({ target: invite.tokenHash });
}

export type CodeCounts = { codes: number; used: number };

/** How many codes a survey has and how many were used. Never which. Null if not the organization's. */
export async function getCodeCounts(db: Db, orgId: string, assessmentId: string): Promise<CodeCounts | null> {
  const [a] = await db
    .select({ id: assessment.id })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  if (!a) return null;
  const [row] = await db
    .select({ codes: count(), used: sql<number>`count(*) filter (where ${invite.used})`.mapWith(Number) })
    .from(invite)
    .where(and(eq(invite.assessmentId, assessmentId), isCode));
  return { codes: row.codes, used: row.used };
}

/**
 * Withdraw every unused code, for lost or spare cards: they stop working at
 * once, with any saved progress. Used codes stay, only to be counted.
 * Returns how many were withdrawn, or null if not the organization's.
 */
export async function withdrawUnusedCodes(db: Db, orgId: string, assessmentId: string): Promise<number | null> {
  return db.transaction(async (tx) => {
    const [a] = await tx
      .select({ status: assessment.status })
      .from(assessment)
      .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)))
      .for("update");
    if (!a) return null;
    const gone = await tx
      .delete(invite)
      .where(and(eq(invite.assessmentId, assessmentId), eq(invite.kind, "code"), eq(invite.used, false)))
      .returning({ groupTag: invite.groupTag });
    if (a.status !== "draft") await rememberGroups(tx, assessmentId, gone.map((g) => g.groupTag));
    return gone.length;
  });
}

export type ReplaceResult =
  | { ok: false; reason: "not-found" | "closed" | "none" }
  | { ok: true; codes: { code: string; group: string | null }[] };

/**
 * A new sheet for a lost or spoiled one: every unused code is withdrawn and
 * the same number made again, group by group. Used codes stay, only to be
 * counted. The new codes are returned once, for printing.
 */
export async function replaceUnusedCodes(db: Db, orgId: string, assessmentId: string): Promise<ReplaceResult> {
  const [a] = await db
    .select({ status: assessment.status, invitesDeletedAt: assessment.invitesDeletedAt })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  if (!a) return { ok: false, reason: "not-found" };
  if (a.status === "closed" || a.invitesDeletedAt) return { ok: false, reason: "closed" };
  const groups = await db.transaction(async (tx) => {
    await tx.select({ id: assessment.id }).from(assessment).where(eq(assessment.id, assessmentId)).for("update");
    const gone = await tx
      .delete(invite)
      .where(and(eq(invite.assessmentId, assessmentId), eq(invite.kind, "code"), eq(invite.used, false)))
      .returning({ groupTag: invite.groupTag });
    if (a.status !== "draft") await rememberGroups(tx, assessmentId, gone.map((g) => g.groupTag));
    const counts = new Map<string | null, number>();
    for (const g of gone) counts.set(g.groupTag, (counts.get(g.groupTag) ?? 0) + 1);
    return counts;
  });
  if (groups.size === 0) return { ok: false, reason: "none" };
  const codes: { code: string; group: string | null }[] = [];
  for (const [group, n] of groups) {
    for (let left = n; left > 0; left -= MAX_CODES_AT_ONCE) {
      const made = await addCodes(db, orgId, assessmentId, Math.min(left, MAX_CODES_AT_ONCE), group);
      if (!made.ok) return { ok: false, reason: made.reason === "not-found" ? "not-found" : "closed" };
      codes.push(...made.codes.map((code) => ({ code, group })));
    }
  }
  return { ok: true, codes };
}
