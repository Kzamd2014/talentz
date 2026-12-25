/**
 * Colleagues sharing an organization. Owners invite, remove and promote;
 * practitioners can do everything else in the dashboard; managers only see
 * the manager view of their own teams. Every change re-checks, inside the same
 * transaction, that the person asking is an owner of that organization, so
 * the rule holds on the server whatever the browser sends.
 *
 * One organization per person: someone already in another organization
 * can't be invited or join.
 */
import { and, asc, count, eq, gt } from "drizzle-orm";
import type { Db } from "@/db";
import { colleagueInvite, companyIdentity, managerTeam, organization, session, user } from "@/db/schema";
import { hashToken, looksLikeToken, newToken } from "@/lib/invites/token";

/** How long a colleague invite works. */
export const COLLEAGUE_INVITE_DAYS = 7;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const cleanEmail = (raw: unknown) => {
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return EMAIL_PATTERN.test(email) && email.length <= 254 ? email : null;
};

export type Role = "owner" | "practitioner" | "manager";
/** The roles an owner can invite someone into. Owners are made, not invited. */
export type InvitableRole = Exclude<Role, "owner">;
export const INVITABLE_ROLES: readonly InvitableRole[] = ["practitioner", "manager"];
export const isInvitableRole = (raw: unknown): raw is InvitableRole => INVITABLE_ROLES.includes(raw as InvitableRole);

export type Colleague = { id: string; email: string; role: Role };
export type PendingInvite = { id: string; email: string; role: InvitableRole; expiresAt: Date };

/** Older accounts can have no role; they count as practitioners. */
const roleOf = (raw: string | null): Role => (raw === "owner" || raw === "manager" ? raw : "practitioner");

/** Everyone in the organization, owners first, and invites still waiting. */
export async function listColleagues(db: Db, orgId: string): Promise<{ members: Colleague[]; invites: PendingInvite[] }> {
  const rows = await db
    .select({ id: user.id, email: user.email, role: user.organizationRole })
    .from(user)
    .where(eq(user.organizationId, orgId))
    .orderBy(asc(user.organizationRole), asc(user.email));
  const invites = await db
    .select({ id: colleagueInvite.id, email: colleagueInvite.email, role: colleagueInvite.role, expiresAt: colleagueInvite.expiresAt })
    .from(colleagueInvite)
    .where(
      and(
        eq(colleagueInvite.organizationId, orgId),
        eq(colleagueInvite.accepted, false),
        gt(colleagueInvite.expiresAt, new Date()),
      ),
    )
    .orderBy(asc(colleagueInvite.email));
  return {
    members: rows.map((r) => ({ ...r, role: roleOf(r.role) })),
    invites: invites.map((i) => ({ ...i, role: i.role === "manager" ? "manager" : "practitioner" })),
  };
}

/**
 * True when `userId` is an owner of `orgId`, read inside the transaction.
 * Locks the organization row first, so owner changes in one organization run
 * one at a time (two owners removing each other can't leave it with none).
 */
export async function isOwner(tx: Tx, orgId: string, userId: string) {
  await tx.select({ id: organization.id }).from(organization).where(eq(organization.id, orgId)).for("update");
  const [row] = await tx
    .select({ role: user.organizationRole })
    .from(user)
    .where(and(eq(user.id, userId), eq(user.organizationId, orgId)));
  return row?.role === "owner";
}

export type InviteResult =
  | { ok: true; token: string; email: string; orgName: string; role: InvitableRole }
  | { ok: false; reason: "not-owner" | "invalid-email" | "invalid-role" | "already-member" | "other-org" };

/**
 * Invite a colleague as a practitioner or a manager. Returns the link's token
 * once, for emailing; only its hash is kept. Inviting the same address again
 * replaces the earlier link (and its role).
 */
export async function inviteColleague(
  db: Db,
  orgId: string,
  ownerId: string,
  rawEmail: unknown,
  rawRole: unknown = "practitioner",
): Promise<InviteResult> {
  const email = cleanEmail(rawEmail);
  if (!email) return { ok: false, reason: "invalid-email" };
  if (!isInvitableRole(rawRole)) return { ok: false, reason: "invalid-role" };
  const role = rawRole;
  return db.transaction(async (tx) => {
    if (!(await isOwner(tx, orgId, ownerId))) return { ok: false, reason: "not-owner" } as const;
    const [existing] = await tx.select({ orgId: user.organizationId }).from(user).where(eq(user.email, email));
    if (existing?.orgId === orgId) return { ok: false, reason: "already-member" } as const;
    if (existing?.orgId) return { ok: false, reason: "other-org" } as const;

    await tx
      .delete(colleagueInvite)
      .where(and(eq(colleagueInvite.organizationId, orgId), eq(colleagueInvite.email, email), eq(colleagueInvite.accepted, false)));
    const token = newToken();
    await tx.insert(colleagueInvite).values({
      organizationId: orgId,
      email,
      tokenHash: hashToken(token),
      role,
      invitedBy: ownerId,
      expiresAt: new Date(Date.now() + COLLEAGUE_INVITE_DAYS * 86_400_000),
    });
    const [org] = await tx.select({ name: organization.name }).from(organization).where(eq(organization.id, orgId));
    return { ok: true, token, email, orgName: org.name, role } as const;
  });
}

/** Withdraw an invite that hasn't been accepted. Returns its email, or null. */
export async function cancelColleagueInvite(db: Db, orgId: string, ownerId: string, inviteId: string): Promise<string | null> {
  return db.transaction(async (tx) => {
    if (!(await isOwner(tx, orgId, ownerId))) return null;
    const deleted = await tx
      .delete(colleagueInvite)
      .where(
        and(eq(colleagueInvite.id, inviteId), eq(colleagueInvite.organizationId, orgId), eq(colleagueInvite.accepted, false)),
      )
      .returning({ email: colleagueInvite.email });
    return deleted[0]?.email ?? null;
  });
}

export type InviteLookup =
  | { state: "ok"; email: string; orgName: string; role: InvitableRole }
  | { state: "invalid" }
  | { state: "expired" }
  | { state: "used" }
  | { state: "other-org"; email: string; orgName: string };

/** What a colleague invite link leads to. Changes nothing. */
export async function lookUpColleagueInvite(db: Db, token: string): Promise<InviteLookup> {
  if (!looksLikeToken(token)) return { state: "invalid" };
  const [row] = await db
    .select({
      email: colleagueInvite.email,
      orgId: colleagueInvite.organizationId,
      orgName: organization.name,
      expiresAt: colleagueInvite.expiresAt,
      accepted: colleagueInvite.accepted,
      role: colleagueInvite.role,
    })
    .from(colleagueInvite)
    .innerJoin(organization, eq(organization.id, colleagueInvite.organizationId))
    .where(eq(colleagueInvite.tokenHash, hashToken(token)));
  if (!row) return { state: "invalid" };
  if (row.accepted) return { state: "used" };
  if (row.expiresAt <= new Date()) return { state: "expired" };
  const [existing] = await db.select({ orgId: user.organizationId }).from(user).where(eq(user.email, row.email));
  if (existing?.orgId && existing.orgId !== row.orgId) return { state: "other-org", email: row.email, orgName: row.orgName };
  return { state: "ok", email: row.email, orgName: row.orgName, role: row.role === "manager" ? "manager" : "practitioner" };
}

export type AcceptResult =
  | { ok: true; email: string; orgId: string; userId: string; role: InvitableRole }
  | { ok: false; reason: "invalid" | "expired" | "used" | "other-org" };

/**
 * Accept an invite: the invited address joins the organization in the invited role
 * (an account is made for it if it has none). Only that address can then
 * sign in, so a forwarded link gives nobody else access.
 */
export async function acceptColleagueInvite(db: Db, token: string): Promise<AcceptResult> {
  if (!looksLikeToken(token)) return { ok: false, reason: "invalid" };
  return db.transaction(async (tx) => {
    const [invite] = await tx
      .select()
      .from(colleagueInvite)
      .where(eq(colleagueInvite.tokenHash, hashToken(token)))
      .for("update");
    if (!invite) return { ok: false, reason: "invalid" } as const;
    if (invite.accepted) return { ok: false, reason: "used" } as const;
    if (invite.expiresAt <= new Date()) return { ok: false, reason: "expired" } as const;

    const [existing] = await tx
      .select({ id: user.id, orgId: user.organizationId })
      .from(user)
      .where(eq(user.email, invite.email))
      .for("update");
    if (existing?.orgId && existing.orgId !== invite.organizationId) return { ok: false, reason: "other-org" } as const;

    const userId = await joinWithInvite(tx, invite, existing);
    const role: InvitableRole = invite.role === "manager" ? "manager" : "practitioner";
    return { ok: true, email: invite.email, orgId: invite.organizationId, userId, role } as const;
  });
}

/**
 * Put the invited address in the organization, in the invited role, and use the
 * invite up. The caller has checked the invite still works and that `existing`
 * (the account at that address, if any) isn't in another organization.
 */
export async function joinWithInvite(
  tx: Tx,
  invite: typeof colleagueInvite.$inferSelect,
  existing: { id: string; orgId: string | null } | undefined,
): Promise<string> {
  const userId = existing?.id ?? crypto.randomUUID();
  if (!existing) {
    await tx.insert(user).values({
      id: userId,
      name: "",
      email: invite.email,
      organizationId: invite.organizationId,
      organizationRole: invite.role,
    });
  } else if (!existing.orgId) {
    await tx
      .update(user)
      .set({ organizationId: invite.organizationId, organizationRole: invite.role, updatedAt: new Date() })
      .where(eq(user.id, existing.id));
  }
  await tx.update(colleagueInvite).set({ accepted: true }).where(eq(colleagueInvite.id, invite.id));
  return userId;
}

export type MemberChange = "ok" | "not-owner" | "not-found" | "self" | "last-owner" | "manager";

/**
 * Remove a colleague from the organization. They are signed out everywhere,
 * so they lose access on their next request. Owners can't remove themselves,
 * and the organization always keeps an owner.
 */
export async function removeColleague(db: Db, orgId: string, ownerId: string, targetId: string): Promise<MemberChange> {
  if (ownerId === targetId) return "self";
  return db.transaction(async (tx) => {
    if (!(await isOwner(tx, orgId, ownerId))) return "not-owner";
    const [target] = await tx
      .select({ role: user.organizationRole })
      .from(user)
      .where(and(eq(user.id, targetId), eq(user.organizationId, orgId)))
      .for("update");
    if (!target) return "not-found";
    if (target.role === "owner") {
      const [{ owners }] = await tx
        .select({ owners: count() })
        .from(user)
        .where(and(eq(user.organizationId, orgId), eq(user.organizationRole, "owner")));
      if (owners <= 1) return "last-owner";
    }
    await tx
      .update(user)
      .set({ organizationId: null, organizationRole: null, updatedAt: new Date() })
      .where(eq(user.id, targetId));
    await tx.delete(session).where(eq(session.userId, targetId));
    // Coming back later starts from a new invite, not an old company sign-in link.
    await tx.delete(companyIdentity).where(eq(companyIdentity.userId, targetId));
    // A removed manager no longer looks after any team here.
    await tx.delete(managerTeam).where(eq(managerTeam.userId, targetId));
    return "ok";
  });
}

/**
 * Make a practitioner an owner too. Managers can't become owners directly:
 * owners see everything, which a manager by design does not.
 */
export async function makeOwner(db: Db, orgId: string, ownerId: string, targetId: string): Promise<MemberChange> {
  return db.transaction(async (tx) => {
    if (!(await isOwner(tx, orgId, ownerId))) return "not-owner";
    const [target] = await tx
      .select({ role: user.organizationRole })
      .from(user)
      .where(and(eq(user.id, targetId), eq(user.organizationId, orgId)));
    if (target?.role === "manager") return "manager";
    const updated = await tx
      .update(user)
      .set({ organizationRole: "owner", updatedAt: new Date() })
      .where(and(eq(user.id, targetId), eq(user.organizationId, orgId)))
      .returning({ id: user.id });
    return updated.length ? "ok" : "not-found";
  });
}
