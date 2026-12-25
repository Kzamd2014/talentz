/**
 * Requiring company sign-in: who has to sign in with their organization's own
 * service, and may not use an email link, Google or Microsoft.
 *
 * It holds only while the service is on and the person's address is at a domain
 * the organization has proved, so it lifts by itself when either stops being
 * true. Owners are always left out: an email link is their way back in when the
 * service or its settings break.
 */
import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { companyConnection, companyIdentity, organizationDomain, user } from "@/db/schema";

// Drizzle leaves table names out of single-table queries, so columns inside the
// subqueries are written out in full here: a bare name could mean either table.
const person = sql.raw('"user"');
const domainOfUser = sql`lower(substring(${person}."email" from '@([^@]*)$'))`;
const provedDomain = sql`exists (select 1 from ${organizationDomain} d where d.org_id = ${person}."organization_id" and d.verified_at is not null and d.domain = ${domainOfUser})`;

/** For a query on `user`: whether this person has to use company sign-in. */
export const mustUseCompany = sql<boolean>`(${person}."organization_role" is distinct from 'owner' and exists (select 1 from ${companyConnection} c where c.org_id = ${person}."organization_id" and c.enabled and c.required) and ${provedDomain})`;

export async function mustUseCompanySignIn(db: Db, email: string): Promise<boolean> {
  const [row] = await db.select({ must: mustUseCompany }).from(user).where(eq(user.email, email.trim().toLowerCase()));
  return row?.must === true;
}

export type Coverage = {
  /** People it applies to, once required. */
  covered: number;
  /** How many of them have never signed in through the service. */
  unused: number;
  /** Addresses at no proved domain, who keep using email links. */
  outside: string[];
  owners: number;
};

/** Who requiring company sign-in does and doesn't reach, for an owner deciding. Owners are never covered. */
export async function companyCoverage(db: Db, orgId: string): Promise<Coverage> {
  const rows = await db
    .select({ email: user.email, role: user.organizationRole, proved: sql<boolean>`${provedDomain}`, used: isNotNull(companyIdentity.userId).mapWith(Boolean) })
    .from(user)
    .leftJoin(companyIdentity, and(eq(companyIdentity.userId, user.id), eq(companyIdentity.orgId, orgId)))
    .where(eq(user.organizationId, orgId))
    .orderBy(asc(user.email));
  const others = rows.filter((r) => r.role !== "owner");
  const covered = others.filter((r) => r.proved);
  return { covered: covered.length, unused: covered.filter((r) => !r.used).length, outside: others.filter((r) => !r.proved).map((r) => r.email), owners: rows.length - others.length };
}
