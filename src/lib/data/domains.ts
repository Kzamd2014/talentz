/**
 * An organization's email domains, and the proof that they are its own.
 * Everything company sign-in does rests on this: an identity provider is only
 * believed about addresses at a domain its organization has proved.
 *
 * Only an exact domain counts. Proving example.com says nothing about
 * hr.example.com, which may belong to someone else.
 */
import { randomBytes } from "node:crypto";
import { and, asc, count, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { organizationDomain } from "@/db/schema";
import { cleanDomain } from "@/lib/sso/domain";
import { lookUpTxt, proofRecordName, type TxtResolver } from "@/lib/sso/dns";
import { isOwner } from "./colleagues";

export const MAX_DOMAINS = 10;

type Owner = { orgId: string; userId: string };

export type DomainView = { id: string; domain: string; recordName: string; recordValue: string; verifiedAt: Date | null };

export async function listDomains(db: Db, orgId: string): Promise<DomainView[]> {
  const rows = await db.select().from(organizationDomain).where(eq(organizationDomain.orgId, orgId)).orderBy(asc(organizationDomain.domain));
  return rows.map((r) => ({
    id: r.id,
    domain: r.domain,
    recordName: proofRecordName(r.domain),
    recordValue: r.proof,
    verifiedAt: r.verifiedAt,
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
  | { ok: true; domain: string; already: boolean }
  | { ok: false; reason: "not-owner" | "not-found" | "no-record" | "wrong-record" | "lookup-failed" | "taken" };

/**
 * Look for the domain's record, and mark the domain proved if it is there.
 * The first organization to prove a domain keeps it until it removes it, so
 * nobody can move a working sign-in to another organization.
 */
export async function verifyDomain(db: Db, owner: Owner, id: string, resolve: TxtResolver = lookUpTxt): Promise<VerifyDomainResult> {
  const mine = and(eq(organizationDomain.id, id), eq(organizationDomain.orgId, owner.orgId));
  const [row] = await db.select().from(organizationDomain).where(mine);
  if (!row) return { ok: false, reason: "not-found" };
  if (row.verifiedAt) return { ok: true, domain: row.domain, already: true };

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
          .set({ verifiedAt: new Date() })
          .where(and(mine, eq(organizationDomain.proof, row.proof)))
          .returning({ id: organizationDomain.id }),
      );
      return updated.length ? ({ ok: true, domain: row.domain, already: false } as const) : ({ ok: false, reason: "not-found" } as const);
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

/** Take a domain off the list. Returns its name, or null when nothing was removed. */
export async function removeDomain(db: Db, owner: Owner, id: string): Promise<string | null> {
  return db.transaction(async (tx) => {
    if (!(await isOwner(tx, owner.orgId, owner.userId))) return null;
    const [gone] = await tx
      .delete(organizationDomain)
      .where(and(eq(organizationDomain.id, id), eq(organizationDomain.orgId, owner.orgId)))
      .returning({ domain: organizationDomain.domain });
    return gone?.domain ?? null;
  });
}
