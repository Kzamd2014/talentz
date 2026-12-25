/**
 * An organization's own sign-in service: its settings, and deciding which
 * account a person who comes back from it may use.
 *
 * What keeps organizations apart:
 * - a service is only believed about addresses at domains its organization has
 *   proved (domains.ts), checked again on every sign-in;
 * - it only opens accounts already in that organization, or ones an owner has
 *   invited. It never makes, moves or opens anyone else's account;
 * - it never changes how anyone in another organization signs in.
 */
import { and, eq, gt, isNotNull } from "drizzle-orm";
import type { Db } from "@/db";
import { colleagueInvite, companyConnection, companyIdentity, organization, organizationDomain, user } from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/ai/crypto";
import { isDemo } from "@/lib/demo";
import { emailDomain } from "@/lib/sso/domain";
import { type Claims, cleanIssuer, type Service } from "@/lib/sso/oidc";
import { cleanEmail, isOwner, joinWithInvite } from "./colleagues";

type Owner = { orgId: string; userId: string };

export type CompanySignInView = { issuer: string; clientId: string; testedAt: Date | null; enabled: boolean; required: boolean; linked: number };

/** The settings for an owner's page. Never the secret. */
export async function getCompanySignIn(db: Db, orgId: string): Promise<CompanySignInView | null> {
  const [row] = await db.select().from(companyConnection).where(eq(companyConnection.orgId, orgId));
  if (!row) return null;
  const linked = await db.$count(companyIdentity, eq(companyIdentity.orgId, orgId));
  return { issuer: row.issuer, clientId: row.clientId, testedAt: row.testedAt, enabled: row.enabled, required: row.enabled && row.required, linked };
}

export type SaveResult = { ok: true } | { ok: false; reason: "not-owner" | "bad-issuer" | "shared-issuer" | "bad-client-id" | "bad-secret" | "secret-needed" };

const plain = (raw: unknown, max: number) => {
  const text = typeof raw === "string" ? raw.trim() : "";
  return text && text.length <= max && !/[\s\u0000-\u001f\u007f]/.test(text) ? text : null;
};

/**
 * Save the settings. Any change turns company sign-in off, and stops
 * requiring it, until an owner tries it again. A saved secret is only kept for the same service and client id, so
 * it can't be sent somewhere new by someone who doesn't know it.
 */
export async function saveCompanySignIn(db: Db, owner: Owner, input: { issuer: unknown; clientId: unknown; clientSecret: unknown }): Promise<SaveResult> {
  const issuer = cleanIssuer(input.issuer);
  if (!issuer.ok) return { ok: false, reason: issuer.reason === "shared" ? "shared-issuer" : "bad-issuer" };
  const clientId = plain(input.clientId, 300);
  if (!clientId) return { ok: false, reason: "bad-client-id" };
  const typed = typeof input.clientSecret === "string" && input.clientSecret.trim() !== "";
  const secret = plain(input.clientSecret, 1000);
  if (typed && !secret) return { ok: false, reason: "bad-secret" };

  return db.transaction(async (tx) => {
    if (!(await isOwner(tx, owner.orgId, owner.userId))) return { ok: false, reason: "not-owner" } as const;
    const [old] = await tx.select().from(companyConnection).where(eq(companyConnection.orgId, owner.orgId)).for("update");
    const same = old?.issuer === issuer.issuer && old.clientId === clientId;
    if (!secret && !same) return { ok: false, reason: "secret-needed" } as const;
    // Services can give people different lasting ids per client, so old links would point nowhere, or to someone else.
    if (old && !same) await tx.delete(companyIdentity).where(eq(companyIdentity.orgId, owner.orgId));
    const values = {
      issuer: issuer.issuer,
      clientId,
      clientSecretEncrypted: secret ? encryptSecret(secret) : old!.clientSecretEncrypted,
      version: crypto.randomUUID(),
      testedAt: null,
      enabled: false,
      required: false,
      updatedAt: new Date(),
    };
    await tx.insert(companyConnection).values({ orgId: owner.orgId, ...values }).onConflictDoUpdate({ target: companyConnection.orgId, set: values });
    return { ok: true } as const;
  });
}

export type SwitchResult = "ok" | "not-owner" | "not-set-up" | "not-tested" | "no-domain";

/** Turn company sign-in on (only once tried, and with a proved domain) or off. */
export async function switchCompanySignIn(db: Db, owner: Owner, on: boolean): Promise<SwitchResult> {
  return db.transaction(async (tx) => {
    if (!(await isOwner(tx, owner.orgId, owner.userId))) return "not-owner";
    const [row] = await tx.select().from(companyConnection).where(eq(companyConnection.orgId, owner.orgId)).for("update");
    if (!row) return "not-set-up";
    if (on && !row.testedAt) return "not-tested";
    if (on) {
      const proved = await tx.$count(organizationDomain, and(eq(organizationDomain.orgId, owner.orgId), isNotNull(organizationDomain.verifiedAt)));
      if (!proved) return "no-domain";
    }
    await tx.update(companyConnection).set({ enabled: on, ...(on ? {} : { required: false }), updatedAt: new Date() }).where(eq(companyConnection.orgId, owner.orgId));
    return "ok";
  });
}

export type RequireResult = "ok" | "not-owner" | "not-on" | "no-domain";

/** Require company sign-in (only while it is on, with a proved domain) or make it optional again. See company-required.ts. */
export async function requireCompanySignIn(db: Db, owner: Owner, required: boolean): Promise<RequireResult> {
  return db.transaction(async (tx) => {
    if (!(await isOwner(tx, owner.orgId, owner.userId))) return "not-owner";
    const [row] = await tx.select().from(companyConnection).where(eq(companyConnection.orgId, owner.orgId)).for("update");
    if (required) {
      if (!row?.enabled || !row.testedAt) return "not-on";
      const proved = await tx.$count(organizationDomain, and(eq(organizationDomain.orgId, owner.orgId), isNotNull(organizationDomain.verifiedAt)));
      if (!proved) return "no-domain";
    }
    await tx.update(companyConnection).set({ required, updatedAt: new Date() }).where(eq(companyConnection.orgId, owner.orgId));
    return "ok";
  });
}

/** Delete the settings, the secret and every link to it. Accounts stay and use email links. */
export async function removeCompanySignIn(db: Db, owner: Owner): Promise<boolean> {
  return db.transaction(async (tx) => {
    if (!(await isOwner(tx, owner.orgId, owner.userId))) return false;
    return (await tx.delete(companyConnection).where(eq(companyConnection.orgId, owner.orgId)).returning({ orgId: companyConnection.orgId })).length > 0;
  });
}

/**
 * Forget who is linked, so each person is matched by their address again the
 * next time. For when accounts were made afresh at the service.
 */
export async function unlinkCompanySignIn(db: Db, owner: Owner): Promise<boolean> {
  return db.transaction(async (tx) => {
    if (!(await isOwner(tx, owner.orgId, owner.userId))) return false;
    await tx.delete(companyIdentity).where(eq(companyIdentity.orgId, owner.orgId));
    return true;
  });
}

function toService(row: typeof companyConnection.$inferSelect): Service | null {
  const clientSecret = decryptSecret(row.clientSecretEncrypted);
  return clientSecret ? { orgId: row.orgId, version: row.version, issuer: row.issuer, clientId: row.clientId, clientSecret } : null;
}

/** An organization's service, for a trial by one of its owners. */
export async function serviceForTrial(db: Db, orgId: string): Promise<Service | null> {
  if (isDemo()) return null;
  const [row] = await db.select().from(companyConnection).where(eq(companyConnection.orgId, orgId));
  return row ? toService(row) : null;
}

/** The service that looks after an address: the one whose organization has proved its domain and turned it on. */
export async function serviceForEmail(db: Db, rawEmail: unknown): Promise<Service | null> {
  const domain = emailDomain(rawEmail);
  if (isDemo() || !domain) return null;
  const [row] = await db
    .select({ connection: companyConnection })
    .from(organizationDomain)
    .innerJoin(companyConnection, eq(companyConnection.orgId, organizationDomain.orgId))
    .where(and(eq(organizationDomain.domain, domain), isNotNull(organizationDomain.verifiedAt), eq(companyConnection.enabled, true)));
  return row ? toService(row.connection) : null;
}

/** Whether anyone here uses company sign-in, so the sign-in page can leave the choice out when nobody does. */
export async function anyCompanySignIn(db: Db): Promise<boolean> {
  if (isDemo()) return false;
  const rows = await db.select({ orgId: companyConnection.orgId }).from(companyConnection).where(eq(companyConnection.enabled, true)).limit(1);
  return rows.length > 0;
}

export type Refusal =
  /** The settings changed, or it was turned off, since this sign-in began. */
  | "changed"
  | "no-email"
  | "unconfirmed"
  | "other-domain"
  | "no-account"
  | "other-org"
  | "different-person";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** The address the service vouches for, if it is one it can vouch for. */
async function vouchedEmail(tx: Tx, orgId: string, claims: Claims): Promise<{ ok: true; email: string } | { ok: false; reason: Refusal }> {
  const email = cleanEmail(claims.email);
  const domain = emailDomain(claims.email);
  if (!email || !domain) return { ok: false, reason: "no-email" };
  if (claims.emailVerified === false || claims.emailVerified === "false" || claims.guest) return { ok: false, reason: "unconfirmed" };
  // Google signs in everyone, not one organization: only its Workspace accounts for this very domain count.
  if (new URL(claims.issuer).hostname === "accounts.google.com" && claims.hostedDomain !== domain) return { ok: false, reason: "unconfirmed" };
  const [proved] = await tx
    .select({ id: organizationDomain.id })
    .from(organizationDomain)
    .where(and(eq(organizationDomain.orgId, orgId), eq(organizationDomain.domain, domain), isNotNull(organizationDomain.verifiedAt)))
    .for("share");
  return proved ? { ok: true, email } : { ok: false, reason: "other-domain" };
}

/** The settings, held still until the transaction ends, or null if they changed since the attempt began. */
async function sameConnection(tx: Tx, service: { orgId: string; version: string }) {
  const [row] = await tx
    .select()
    .from(companyConnection)
    .where(and(eq(companyConnection.orgId, service.orgId), eq(companyConnection.version, service.version)))
    .for("update");
  return row ?? null;
}

export type TrialResult = { ok: true; email: string } | { ok: false; reason: Refusal };

/** Finish an owner's trial: note that these exact settings work. Signs nobody in and links nobody. */
export async function finishTrial(db: Db, owner: Owner, service: { orgId: string; version: string }, claims: Claims): Promise<TrialResult> {
  return db.transaction(async (tx) => {
    if (service.orgId !== owner.orgId || !(await isOwner(tx, owner.orgId, owner.userId))) return { ok: false, reason: "changed" } as const;
    if (!(await sameConnection(tx, service))) return { ok: false, reason: "changed" } as const;
    const vouched = await vouchedEmail(tx, owner.orgId, claims);
    if (!vouched.ok) return vouched;
    await tx.update(companyConnection).set({ testedAt: new Date() }).where(eq(companyConnection.orgId, owner.orgId));
    return vouched;
  });
}

export type SettleResult = { ok: true; userId: string; email: string; joined: boolean } | { ok: false; reason: Refusal };

/** Decide which account someone back from the service may use, linking or joining it the first time. */
export async function settleCompanySignIn(db: Db, service: { orgId: string; version: string }, claims: Claims): Promise<SettleResult> {
  const { orgId } = service;
  return db.transaction(async (tx) => {
    // The organization first, the order owners' changes lock in, so neither can block the other for good.
    await tx.select({ id: organization.id }).from(organization).where(eq(organization.id, orgId)).for("key share");
    const connection = await sameConnection(tx, service);
    if (!connection?.enabled) return { ok: false, reason: "changed" } as const;
    if (!claims.subject || claims.subject.length > 500 || /[\u0000-\u001f\u007f]/.test(claims.subject)) return { ok: false, reason: "changed" } as const;
    const vouched = await vouchedEmail(tx, orgId, claims);
    if (!vouched.ok) return vouched;
    const { email } = vouched;

    // Someone who has been before: the service's lasting id decides, whatever their address is now.
    const [link] = await tx
      .select({ userId: user.id, email: user.email, orgId: user.organizationId })
      .from(companyIdentity)
      .innerJoin(user, eq(user.id, companyIdentity.userId))
      .where(and(eq(companyIdentity.orgId, orgId), eq(companyIdentity.subject, claims.subject)));
    if (link) return link.orgId === orgId ? ({ ok: true, userId: link.userId, email: link.email, joined: false } as const) : ({ ok: false, reason: "no-account" } as const);

    // The invite before the account, the order accepting an invite locks them in.
    const [invite] = await tx
      .select()
      .from(colleagueInvite)
      .where(and(eq(colleagueInvite.organizationId, orgId), eq(colleagueInvite.email, email), eq(colleagueInvite.accepted, false), gt(colleagueInvite.expiresAt, new Date())))
      .for("update");
    const [existing] = await tx.select({ id: user.id, orgId: user.organizationId }).from(user).where(eq(user.email, email)).for("update");
    if (existing?.orgId && existing.orgId !== orgId) return { ok: false, reason: "other-org" } as const;
    let userId = existing?.orgId ? existing.id : null;
    if (userId) {
      const [taken] = await tx
        .select({ subject: companyIdentity.subject })
        .from(companyIdentity)
        .where(and(eq(companyIdentity.orgId, orgId), eq(companyIdentity.userId, userId)));
      if (taken) return { ok: false, reason: "different-person" } as const;
    } else {
      if (!invite) return { ok: false, reason: "no-account" } as const;
      userId = await joinWithInvite(tx, invite, existing);
    }
    await tx.insert(companyIdentity).values({ orgId, subject: claims.subject, userId });
    await tx.update(user).set({ emailVerified: true, updatedAt: new Date() }).where(eq(user.id, userId));
    return { ok: true, userId, email, joined: !existing?.orgId } as const;
  });
}
