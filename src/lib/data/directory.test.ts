/**
 * Connecting a staff directory, against a real Postgres (skipped without
 * DATABASE_URL; runs in CI). The provider is faked; nothing here calls out.
 */
import { createHash } from "node:crypto";
import { eq, inArray, like } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { directoryConnection, organization, user, verification } from "@/db/schema";
import { decryptSecret } from "@/lib/ai/crypto";
import { disconnectDirectory, finishConnection, getConnection, startConnection } from "./directory";

const hasDb = Boolean(process.env.DATABASE_URL);
const GRAPH = "https://graph.microsoft.com/User.Read.All";

describe.skipIf(!hasDb)("directory connection (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  let orgA = "";
  let orgB = "";
  let ana = { userId: "", orgId: "" };
  let ben = { userId: "", orgId: "" };
  let bo = { userId: "", orgId: "" };

  async function owner(orgId: string, name: string) {
    const id = crypto.randomUUID();
    await db.insert(user).values({ id, name, email: `${name}-${run}@dir.test`, organizationId: orgId, organizationRole: "owner" });
    return { userId: id, orgId };
  }

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Directory A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Directory B" }).returning();
    ana = await owner(orgA, "ana");
    ben = await owner(orgA, "ben");
    bo = await owner(orgB, "bo");
  });

  beforeEach(() => {
    vi.stubEnv("DIRECTORY_MICROSOFT_CLIENT_ID", "ms-id");
    vi.stubEnv("DIRECTORY_MICROSOFT_CLIENT_SECRET", "ms-secret");
    vi.stubEnv("DIRECTORY_MICROSOFT_TENANT_ID", "contoso.onmicrosoft.com");
    vi.stubEnv("DIRECTORY_GOOGLE_CLIENT_ID", "g-id");
    vi.stubEnv("DIRECTORY_GOOGLE_CLIENT_SECRET", "g-secret");
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    if (hasDb) await db.delete(directoryConnection).where(inArray(directoryConnection.orgId, [orgA, orgB]));
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await db.delete(user).where(like(user.email, `%-${run}@dir.test`));
    await client.end();
  });

  /** A provider that grants the right permission and knows its organization. */
  const provider = (over: { scope?: string; refresh?: string; customerId?: string; list?: number } = {}) =>
    vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (/token$/.test(url)) {
        const scope = over.scope ?? (url.includes("google") ? "https://www.googleapis.com/auth/admin.directory.user.readonly" : GRAPH);
        return Response.json({ access_token: "access-token-1", refresh_token: over.refresh ?? "refresh-token-1", scope });
      }
      return Response.json(url.includes("googleapis") ? { users: [{ customerId: over.customerId ?? "C01" }] } : { value: [{ id: "u1" }] }, { status: over.list ?? 200 });
    });

  async function start(who = ana, name: "microsoft" | "google" = "microsoft") {
    const url = new URL((await startConnection(db, who, name))!);
    return { state: url.searchParams.get("state")!, challenge: url.searchParams.get("code_challenge")! };
  }

  it("connects, storing the key encrypted and showing none of it", async () => {
    const { state, challenge } = await start();
    const fetcher = provider();
    expect(await finishConnection(db, ana, { provider: "microsoft", state, code: "code-1" }, fetcher)).toEqual({ ok: true });

    // The verifier sent matches the challenge asked with.
    const verifier = (fetcher.mock.calls[0][1]!.body as URLSearchParams).get("code_verifier")!;
    expect(createHash("sha256").update(verifier).digest("base64url")).toBe(challenge);

    const [row] = await db.select().from(directoryConnection).where(eq(directoryConnection.orgId, orgA));
    expect(row.refreshTokenEncrypted).not.toContain("refresh-token-1");
    expect(decryptSecret(row.refreshTokenEncrypted)).toBe("refresh-token-1");
    const view = await getConnection(db, orgA);
    expect(view).toMatchObject({ provider: "microsoft", status: "connected", connectedBy: `ana-${run}@dir.test` });
    expect(JSON.stringify(view)).not.toMatch(/token|contoso|encrypted/i);
    expect(await getConnection(db, orgB)).toBeNull();
  });

  it("keeps only a hash of the state, and the verifier encrypted, while waiting", async () => {
    const { state } = await start();
    const waiting = JSON.stringify(await db.select().from(verification).where(like(verification.identifier, "directory-connect:%")));
    expect(waiting).not.toContain(state);
    expect(waiting).toContain(createHash("sha256").update(state).digest("hex"));
  });

  it("refuses a return that was forged, replayed, too late, or started by someone else", async () => {
    const fetcher = provider();
    const finish = (who: typeof ana, state: string, p: "microsoft" | "google" = "microsoft", now?: Date) =>
      finishConnection(db, who, { provider: p, state, code: "code-1" }, fetcher, now);
    const refused = { ok: false, reason: "expired" };

    expect(await finish(ana, "made-up-state")).toEqual(refused);
    expect(await finish(ana, "")).toEqual(refused);
    // Another owner of the same organization, an owner of another one, and the other provider's address.
    expect(await finish(ben, (await start()).state)).toEqual(refused);
    expect(await finish(bo, (await start()).state)).toEqual(refused);
    expect(await finish(ana, (await start()).state, "google")).toEqual(refused);
    expect(await finish(ana, (await start()).state, "microsoft", new Date(Date.now() + 11 * 60_000))).toEqual(refused);
    // The same person after moving organization.
    expect(await finish({ ...ana, orgId: orgB }, (await start()).state)).toEqual(refused);
    expect(fetcher).not.toHaveBeenCalled();

    const { state } = await start();
    expect(await finish(ana, state)).toEqual({ ok: true });
    expect(await finish(ana, state)).toEqual(refused);
    expect(await getConnection(db, orgB)).toBeNull();
  });

  it("uses a return only once even when it arrives twice at the same moment", async () => {
    const { state } = await start();
    const results = await Promise.all([1, 2].map(() => finishConnection(db, ana, { provider: "microsoft", state, code: "c" }, provider())));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("stores nothing when the grant is wrong, the account can't read the directory, or approval was declined", async () => {
    for (const [fetcher, reason] of [
      [provider({ scope: `${GRAPH} Mail.Read` }), "wider"],
      [provider({ scope: "User.Read" }), "missing"],
      [provider({ list: 403 }), "not-admin"],
    ] as const) {
      expect(await finishConnection(db, ana, { provider: "microsoft", state: (await start()).state, code: "c" }, fetcher)).toEqual({ ok: false, reason });
    }
    const declined = provider();
    expect(await finishConnection(db, ana, { provider: "microsoft", state: (await start()).state, code: null }, declined)).toEqual({ ok: false, reason: "declined" });
    expect(declined).not.toHaveBeenCalled();
    expect(await getConnection(db, orgA)).toBeNull();
  });

  it("reconnects to the same directory keeping its departments, and refuses a different one", async () => {
    const connect = async (over = {}) => finishConnection(db, ana, { provider: "google", state: (await start(ana, "google")).state, code: "c" }, provider(over));
    expect(await connect()).toEqual({ ok: true });
    await db.update(directoryConnection).set({ departments: ["Wards"], status: "needs_reconnect", problem: "ended", checkedAt: new Date() }).where(eq(directoryConnection.orgId, orgA));
    expect(await connect({ customerId: "C99" })).toEqual({ ok: false, reason: "other-directory" });
    expect(await connect({ refresh: "refresh-token-2" })).toEqual({ ok: true });
    const [row] = await db.select().from(directoryConnection).where(eq(directoryConnection.orgId, orgA));
    expect(row).toMatchObject({ departments: ["Wards"], status: "connected", directoryOrgId: "C01", problem: null, checkedAt: null });
    expect(decryptSecret(row.refreshTokenEncrypted)).toBe("refresh-token-2");
  });

  it("says only that it failed when saving fails, without repeating what was being saved", async () => {
    const { state } = await start();
    const broken = new Proxy(db, {
      get: (target, key) =>
        key === "insert"
          ? () => {
              const chain = { values: () => chain, onConflictDoUpdate: () => chain, returning: () => Promise.reject(new Error("params: encrypted-key")) };
              return chain;
            }
          : Reflect.get(target, key),
    });
    const log = vi.spyOn(console, "error");
    expect(await finishConnection(broken, ana, { provider: "microsoft", state, code: "c" }, provider())).toEqual({ ok: false, reason: "failed" });
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("disconnecting deletes the key at once, even when the provider can't be told", async () => {
    await finishConnection(db, ana, { provider: "google", state: (await start(ana, "google")).state, code: "c" }, provider());
    const down = vi.fn<typeof fetch>(async () => {
      expect(await db.select().from(directoryConnection).where(eq(directoryConnection.orgId, orgA))).toEqual([]);
      throw new Error("offline");
    });
    expect(await disconnectDirectory(db, orgB, down)).toBeNull();
    expect(await disconnectDirectory(db, orgA, down)).toBe("google");
    expect(down).toHaveBeenCalledTimes(1);
    expect(await disconnectDirectory(db, orgA, down)).toBeNull();
  });

  it("starts nothing for a provider that isn't set up", async () => {
    vi.stubEnv("DIRECTORY_GOOGLE_CLIENT_ID", "");
    expect(await startConnection(db, ana, "google")).toBeNull();
  });
});
