/**
 * An organization's staff directory connection (Release 6). Owners only: the
 * callers check that. Nothing here reads or writes survey invites, responses
 * or answers.
 *
 * Starting puts a one-time ticket in `verification`: a hash of the random
 * state, who started it, and an encrypted PKCE verifier. Finishing takes the
 * ticket out, so a return from the provider works once, within ten minutes,
 * and only for the same person in the same organization.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, isNotNull, like, lt, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { directoryConnection, person, user, verification } from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/ai/crypto";
import { appUrl } from "@/lib/app-url";
import { isDemo } from "@/lib/demo";
import { DEMO_DIRECTORY, readDemoDirectory } from "@/lib/directory/demo";
import { authorizeUrl, type DirectoryProvider, directorySettings, exchangeCode, readDirectoryId, revokeAccess } from "@/lib/directory/providers";
import { type DirectoryEntry, readDirectory, type ReadProblem, refreshAccess } from "@/lib/directory/read";

const TICKET = "directory-connect:";
const TICKET_MINUTES = 10;

type Who = { userId: string; orgId: string };
type Ticket = Who & { provider: DirectoryProvider; verifier: string };

const sha256 = (text: string, as: "hex" | "base64url") => createHash("sha256").update(text).digest(as);
const redirectUri = (provider: DirectoryProvider) => `${appUrl()}/dashboard/settings/connections/callback/${provider}`;

/** The provider's address to approve access at, or null when that provider isn't set up. */
export async function startConnection(db: Db, who: Who, provider: DirectoryProvider, now = new Date()): Promise<string | null> {
  const settings = directorySettings(provider);
  if (!settings) return null;
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const ticket: Ticket = { userId: who.userId, orgId: who.orgId, provider, verifier: encryptSecret(verifier) };
  await db.delete(verification).where(and(like(verification.identifier, `${TICKET}%`), lt(verification.expiresAt, now)));
  await db.insert(verification).values({
    id: randomUUID(),
    identifier: TICKET + sha256(state, "hex"),
    value: JSON.stringify(ticket),
    expiresAt: new Date(now.getTime() + TICKET_MINUTES * 60_000),
  });
  return authorizeUrl(settings, { state, challenge: sha256(verifier, "base64url"), redirectUri: redirectUri(provider) });
}

export type ConnectProblem = "expired" | "declined" | "failed" | "wider" | "missing" | "not-admin" | "other-directory";
export type FinishResult = { ok: true } | { ok: false; reason: ConnectProblem };

/** The owner is back from the provider. `code` is null when approval was declined. */
export async function finishConnection(
  db: Db,
  who: Who,
  input: { provider: DirectoryProvider; state: string; code: string | null },
  fetcher: typeof fetch = fetch,
  now = new Date(),
): Promise<FinishResult> {
  // Taking the ticket out is the check: a second return finds nothing.
  const [row] = await db
    .delete(verification)
    .where(eq(verification.identifier, TICKET + sha256(input.state, "hex")))
    .returning({ value: verification.value, expiresAt: verification.expiresAt });
  const ticket = row && row.expiresAt > now ? (JSON.parse(row.value) as Ticket) : null;
  if (!ticket || ticket.userId !== who.userId || ticket.orgId !== who.orgId || ticket.provider !== input.provider) {
    return { ok: false, reason: "expired" };
  }
  if (!input.code) return { ok: false, reason: "declined" };
  const settings = directorySettings(input.provider);
  const verifier = decryptSecret(ticket.verifier);
  if (!settings || !verifier) return { ok: false, reason: "failed" };

  const key = await exchangeCode(settings, { code: input.code, verifier, redirectUri: redirectUri(input.provider) }, fetcher);
  if (!key.ok) return key;
  const directory = await readDirectoryId(settings, key.accessToken, fetcher);
  if (!directory.ok) return directory;

  const fresh = {
    refreshTokenEncrypted: encryptSecret(key.refreshToken),
    connectedBy: who.userId,
    connectedAt: now,
    status: "connected" as const,
    problem: null,
    // So a check still reading with the old key can't write its answer over this.
    checkedAt: null,
  };
  // Reconnecting keeps the chosen departments, so it must be the same directory.
  const saved = await db
    .insert(directoryConnection)
    .values({ orgId: who.orgId, provider: input.provider, directoryOrgId: directory.id, ...fresh })
    .onConflictDoUpdate({
      target: directoryConnection.orgId,
      set: fresh,
      setWhere: and(eq(directoryConnection.provider, input.provider), eq(directoryConnection.directoryOrgId, directory.id)),
    })
    .returning({ orgId: directoryConnection.orgId })
    // Not passed on or logged: a database error repeats what was being saved, which includes the encrypted key.
    .catch(() => null);
  if (!saved) return { ok: false, reason: "failed" };
  return saved.length ? { ok: true } : { ok: false, reason: "other-directory" };
}

export type ConnectionView = {
  provider: DirectoryProvider;
  status: "connected" | "needs_reconnect";
  /** The colleague's email, or null when they have left. */
  connectedBy: string | null;
  connectedAt: Date;
  /** Null until it has been read once. */
  checkedAt: Date | null;
  /** Why the last daily check didn't work, or null. */
  problem: CheckProblem | null;
  waiting: { added: number; changed: number; left: number } | null;
};
export type CheckProblem = OpenProblem | "too-many" | "none-chosen";

/** The connection as the page shows it. Never the key or the provider's ids. */
export async function getConnection(db: Db, orgId: string): Promise<ConnectionView | null> {
  const [row] = await db
    .select({
      provider: directoryConnection.provider,
      status: directoryConnection.status,
      connectedBy: user.email,
      connectedAt: directoryConnection.connectedAt,
      checkedAt: directoryConnection.checkedAt,
      problem: sql<CheckProblem | null>`${directoryConnection.problem}`,
      waiting: directoryConnection.waiting,
    })
    .from(directoryConnection)
    .leftJoin(user, and(eq(user.id, directoryConnection.connectedBy), eq(user.organizationId, orgId)))
    .where(eq(directoryConnection.orgId, orgId));
  return row ?? null;
}

export type OpenProblem = ReadProblem | "not-connected" | "not-set-up";
export type OpenedDirectory = {
  provider: DirectoryProvider;
  directoryOrgId: string;
  /** When it had last been read as this read began, so an older answer never replaces a newer one. */
  checkedAt: Date | null;
  departments: string[] | null;
  entries: DirectoryEntry[];
  leftOut: { guests: number; turnedOff: number };
};

/**
 * Read the connected directory. Nothing from it is stored here. When the
 * provider says access has ended, the connection is marked so, and isn't
 * tried again until an owner reconnects.
 */
export async function openDirectory(
  db: Db,
  orgId: string,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; directory: OpenedDirectory } | { ok: false; reason: OpenProblem }> {
  const [row] = await db.select().from(directoryConnection).where(eq(directoryConnection.orgId, orgId));
  if (!row) return { ok: false, reason: "not-connected" };
  // The demo has its own made-up directory and never calls anyone, whatever is stored or set.
  if (isDemo()) {
    if (row.directoryOrgId !== DEMO_DIRECTORY) return { ok: false, reason: "not-set-up" };
    const { provider, directoryOrgId, departments, checkedAt } = row;
    const { entries, leftOut } = readDemoDirectory();
    return { ok: true, directory: { provider, directoryOrgId, checkedAt, departments, entries, leftOut } };
  }
  if (row.status === "needs_reconnect") return { ok: false, reason: "ended" };
  const settings = directorySettings(row.provider);
  if (!settings || (settings.tenant && settings.tenant !== row.directoryOrgId)) return { ok: false, reason: "not-set-up" };
  // Only while the key is still the one used here, so a reconnect in the meantime is left alone.
  const ours = and(eq(directoryConnection.orgId, orgId), eq(directoryConnection.refreshTokenEncrypted, row.refreshTokenEncrypted));
  const ended = async () => {
    await db.update(directoryConnection).set({ status: "needs_reconnect" }).where(ours);
    return { ok: false, reason: "ended" } as const;
  };

  const key = decryptSecret(row.refreshTokenEncrypted);
  if (!key) return ended();
  const access = await refreshAccess(settings, key, fetcher);
  if (!access.ok) return access.reason === "ended" ? ended() : access;
  if (access.refreshToken && access.refreshToken !== key) {
    const saved = await db
      .update(directoryConnection)
      .set({ refreshTokenEncrypted: encryptSecret(access.refreshToken) })
      .where(ours)
      .then(() => true)
      // Not passed on or logged: a database error repeats what was being saved.
      .catch(() => false);
    if (!saved) return { ok: false, reason: "failed" };
  }
  const read = await readDirectory(settings, row.directoryOrgId, access.accessToken, fetcher);
  if (!read.ok) return read;
  const { provider, directoryOrgId, departments, checkedAt } = row;
  return { ok: true, directory: { provider, directoryOrgId, checkedAt, departments, entries: read.entries, leftOut: read.leftOut } };
}

/** Delete the saved key first, then tell the provider. Returns which provider it was, or null when none was connected. */
export async function disconnectDirectory(db: Db, orgId: string, fetcher: typeof fetch = fetch): Promise<DirectoryProvider | null> {
  const row = await db.transaction(async (tx) => {
    const [gone] = await tx
      .delete(directoryConnection)
      .where(eq(directoryConnection.orgId, orgId))
      .returning({ provider: directoryConnection.provider, key: directoryConnection.refreshTokenEncrypted });
    // The people stay; the directory's ids for them don't.
    if (gone) await tx.update(person).set({ directoryId: null }).where(and(eq(person.orgId, orgId), isNotNull(person.directoryId)));
    return gone;
  });
  if (!row) return null;
  const key = decryptSecret(row.key);
  if (key && !isDemo()) await revokeAccess(row.provider, key, fetcher);
  return row.provider;
}
