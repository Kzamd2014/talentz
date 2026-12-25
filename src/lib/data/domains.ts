/**
 * An organization's email domains, and the proof that they are its own.
 * Everything company sign-in does rests on this: an identity provider is only
 * believed about addresses at a domain its organization has proved.
 *
 * Only an exact domain counts. Proving example.com says nothing about
 * hr.example.com, which may belong to someone else.
 */
import { randomBytes } from "node:crypto";
import { and, asc, count, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { activity, companyConnection, organization, organizationDomain } from "@/db/schema";
import { isDemo } from "@/lib/demo";
import { cleanDomain } from "@/lib/sso/domain";
import { lookUpTxt, proofRecordName, type TxtResolver } from "@/lib/sso/dns";
import { isOwner } from "./colleagues";

export const MAX_DOMAINS = 10;

type Owner = { orgId: string; userId: string };

export type DomainView = { id: string; domain: string; recordName: string; recordValue: string; verifiedAt: Date | null; missingSince: Date | null };

export async function listDomains(db: Db, orgId: string): Promise<DomainView[]> {
  const rows = await db.select().from(organizationDomain).where(eq(organizationDomain.orgId, orgId)).orderBy(asc(organizationDomain.domain));
  return rows.map((r) => ({
    id: r.id,
    domain: r.domain,
    recordName: proofRecordName(r.domain),
    recordValue: r.proof,
    verifiedAt: r.verifiedAt,
    missingSince: r.missingSince,
  }));
}

export type AddDomainResult = { ok: true; domain: string } | { ok: false; reason: "not-owner" | "invalid" | "already-listed" | "too-many" };

/** List a domain. It counts for nothing until verifyDomain finds its record. */
export async function addDomain(db: Db, owner: Owner, raw: unknown): Promise<AddDomainResult> {
  const domain = cleanDomain(raw);
  if (!domain) return { ok: false, reason: "invalid" };
  return db.transaction(async (tx) => {
    if (!(await isOwner(tx, owner.orgId, owner.userId))) return { ok: false, reason: "not-owner" } as const;
    const [{ total }] = await tx.select({ total: count() }).from(organizationDomain).where(eq(organizationDomain.orgId, owner.orgId));
    if (total >= MAX_DOMAINS) return { ok: false, reason: "too-many" } as const;
    const added = await tx
      .insert(organizationDomain)
      .values({ orgId: owner.orgId, domain, proof: `talentz-verify=${randomBytes(20).toString("hex")}` })
      .onConflictDoNothing()
      .returning({ id: organizationDomain.id });
    return added.length ? ({ ok: true, domain } as const) : ({ ok: false, reason: "already-listed" } as const);
  });
}

export type VerifyDomainResult =
  | { ok: true; domain: string; already: boolean; /** Company sign-in is required, so it now is for people at this domain too. */ required: boolean }
  | { ok: false; reason: "not-owner" | "not-found" | "no-record" | "wrong-record" | "lookup-failed" | "taken" };

/**
 * Look for the domain's record, and mark the domain proved if it is there.
 * The first organization to prove a domain keeps it until it removes it or its
 * record has been gone for a week (recheckDomains), so nobody can quietly move
 * a working sign-in to another organization.
 */
export async function verifyDomain(db: Db, owner: Owner, id: string, resolve: TxtResolver = lookUpTxt): Promise<VerifyDomainResult> {
  const mine = and(eq(organizationDomain.id, id), eq(organizationDomain.orgId, owner.orgId));
  const [row] = await db.select().from(organizationDomain).where(mine);
  if (!row) return { ok: false, reason: "not-found" };
  if (row.verifiedAt) return { ok: true, domain: row.domain, already: true, required: false };

  // Looked up before the transaction, so a slow DNS server holds no locks.
  const found = await resolve(proofRecordName(row.domain));
  if (found.state === "failed") return { ok: false, reason: "lookup-failed" };
  if (found.state === "none") return { ok: false, reason: "no-record" };
  if (!found.values.some((value) => value.trim() === row.proof)) return { ok: false, reason: "wrong-record" };

  return db.transaction(async (tx) => {
    if (!(await isOwner(tx, owner.orgId, owner.userId))) return { ok: false, reason: "not-owner" } as const;
    try {
      // A savepoint, so losing a race for the domain doesn't break the transaction.
      const updated = await tx.transaction((inner) =>
        inner
          .update(organizationDomain)
          .set({ verifiedAt: new Date(), checkedAt: new Date(), missingSince: null })
          .where(and(mine, eq(organizationDomain.proof, row.proof)))
          .returning({ id: organizationDomain.id }),
      );
      const [service] = await tx
        .select({ required: companyConnection.required })
        .from(companyConnection)
        .where(and(eq(companyConnection.orgId, owner.orgId), eq(companyConnection.enabled, true)));
      return updated.length ? ({ ok: true, domain: row.domain, already: false, required: service?.required === true } as const) : ({ ok: false, reason: "not-found" } as const);
    } catch (error) {
      if (isUniqueViolation(error)) return { ok: false, reason: "taken" } as const;
      throw error;
    }
  });
}

/** Drizzle wraps the database's error, so look at the cause too. */
function isUniqueViolation(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * With no proved domain left, requiring company sign-in reaches nobody and its
 * setting is out of sight. Clear it, so proving a domain later can't bring it
 * back unasked.
 */
async function liftWhenNoneLeft(tx: Tx, orgId: string) {
  const left = await tx.$count(organizationDomain, and(eq(organizationDomain.orgId, orgId), isNotNull(organizationDomain.verifiedAt)));
  if (!left) await tx.update(companyConnection).set({ required: false }).where(eq(companyConnection.orgId, orgId));
}

/** Take a domain off the list. Returns its name, or null when nothing was removed. */
export async function removeDomain(db: Db, owner: Owner, id: string): Promise<string | null> {
  return db.transaction(async (tx) => {
    if (!(await isOwner(tx, owner.orgId, owner.userId))) return null;
    const [gone] = await tx
      .delete(organizationDomain)
      .where(and(eq(organizationDomain.id, id), eq(organizationDomain.orgId, owner.orgId)))
      .returning({ domain: organizationDomain.domain });
    if (gone) await liftWhenNoneLeft(tx, owner.orgId);
    return gone?.domain ?? null;
  });
}

/** How long a proved domain's record can be gone before the domain stops counting. */
export const MISSING_DAYS = 7;
/** A little under a day, so a daily job that starts early still runs. */
const EVERY = 20 * 3_600_000;

/**
 * The daily look at every proved domain. A domain can be sold or lapse, and its
 * old owner must not go on vouching for the new owner's addresses. The record
 * has to be gone for a week first, so a slip while editing DNS can be put
 * right, and "no answer" never counts as gone.
 */
export async function recheckDomains(
  db: Db,
  { now = new Date(), resolve = lookUpTxt, budget = 60_000, atOnce = 5, orgIds }: { now?: Date; resolve?: TxtResolver; budget?: number; atOnce?: number; /** Tests only. */ orgIds?: string[] } = {},
): Promise<{ checked: number; missing: number; lapsed: number }> {
  const totals = { checked: 0, missing: 0, lapsed: 0 };
  if (isDemo()) return totals;
  const queue = await db
    .select()
    .from(organizationDomain)
    .where(
      and(
        isNotNull(organizationDomain.verifiedAt),
        or(isNull(organizationDomain.checkedAt), lt(organizationDomain.checkedAt, new Date(now.getTime() - EVERY))),
        orgIds ? inArray(organizationDomain.orgId, orgIds) : undefined,
      ),
    )
    .orderBy(sql`${organizationDomain.checkedAt} asc nulls first`, asc(organizationDomain.id));

  const started = Date.now();
  const worker = async () => {
    for (let row = queue.shift(); row && Date.now() - started < budget; row = queue.shift()) {
      const found = await resolve(proofRecordName(row.domain));
      // Nobody answered: say nothing and look again next time.
      if (found.state === "failed") continue;
      totals.checked++;
      // Only while it is still the same proof we looked for.
      const same = and(eq(organizationDomain.id, row.id), eq(organizationDomain.verifiedAt, row.verifiedAt!));
      if (found.state === "found" && found.values.some((value) => value.trim() === row.proof)) {
        await db.update(organizationDomain).set({ checkedAt: now, missingSince: null }).where(same);
        continue;
      }
      totals.missing++;
      const since = row.missingSince ?? now;
      if (now.getTime() - since.getTime() < MISSING_DAYS * 86_400_000) {
        await db.update(organizationDomain).set({ checkedAt: now, missingSince: since }).where(same);
        continue;
      }
      const lapsed = await db.transaction(async (tx) => {
        // The organization first, like an owner's changes, so the two take turns.
        await tx.select({ id: organization.id }).from(organization).where(eq(organization.id, row.orgId)).for("update");
        const gone = await tx.update(organizationDomain).set({ verifiedAt: null, checkedAt: now, missingSince: null }).where(same).returning({ id: organizationDomain.id });
        if (gone.length) await liftWhenNoneLeft(tx, row.orgId);
        return gone.length > 0;
      });
      if (!lapsed) continue;
      totals.lapsed++;
      await db.insert(activity).values({ organizationId: row.orgId, userId: null, actorEmail: "Talentz", action: "domain_lapsed", subject: row.domain });
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
  return totals;
}
