/**
 * The demo's made-up staff directory, against a real Postgres (skipped
 * without DATABASE_URL; runs in CI). It must never call out.
 */
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { directoryConnection, organization, person, user } from "@/db/schema";
import { syncBundledTemplates } from "@/templates/sync";
import { setUpDemoOrg } from "./demo";
import { disconnectDirectory, getConnection, openDirectory } from "./directory";
import { connectDemoDirectory } from "./directory-demo";
import { checkDirectories } from "./directory-check";
import { applyDirectory, reviewDirectory } from "./directory-people";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("the demo's staff directory (database)", { timeout: 60_000 }, () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const orgIds: string[] = [];
  const userIds: string[] = [];
  const outside = vi.fn<typeof fetch>(async () => {
    throw new Error("The demo called out.");
  });

  async function visitor() {
    const userId = crypto.randomUUID();
    // Not marked as a demo visitor, so tests that count those aren't disturbed.
    await db.insert(user).values({ id: userId, name: "", email: `${userId}@demo.talentz.invalid` });
    userIds.push(userId);
    const orgId = await setUpDemoOrg(db, userId);
    orgIds.push(orgId);
    return { orgId, userId };
  }

  beforeEach(() => {
    vi.stubEnv("DEMO_MODE", "on");
    vi.stubGlobal("fetch", outside);
  });
  afterEach(() => {
    expect(outside).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  it("shows new starters, a team move, a changed email and a leaver, then nothing once applied", async () => {
    await syncBundledTemplates(db);
    const who = await visitor();
    const names = async () => (await db.select({ name: person.name }).from(person).where(eq(person.orgId, who.orgId))).map((p) => p.name).sort();
    const before = await names();
    expect(await connectDemoDirectory(db, who)).toBe(true);
    expect(await names()).toEqual(before);
    expect(await getConnection(db, who.orgId)).toMatchObject({ status: "connected" });

    const first = await reviewDirectory(db, who.orgId);
    expect(first).toMatchObject({ ok: true, chosen: null });
    const review = await reviewDirectory(db, who.orgId, ["Operations", "Sales"]);
    if (!review.ok || !review.preview) throw new Error("no preview");
    const p = review.preview;
    expect(p.adds).toHaveLength(2);
    expect(p.unclear).toHaveLength(1);
    expect(p.changes).toEqual([
      { label: "Grace Kim-Lopez", was: "Grace Kim", fields: ["name", "email"] },
      { label: "Hugo Martin", was: null, fields: ["team"] },
    ]);
    expect(p.leavers).toEqual([expect.objectContaining({ label: "Dana Whitfield", reason: "gone" })]);
    expect(review.leftOut).toEqual({ guests: 1, turnedOff: 1 });

    const choices = { fingerprint: review.fingerprint!, adds: true, changes: true, unclear: [], leavers: p.leavers.map((l) => l.id), allLeavers: false, managerLinks: [] };
    expect(await applyDirectory(db, who, choices)).toMatchObject({ ok: true, summary: { added: 2, updated: 2, removed: 1 } });
    const again = await reviewDirectory(db, who.orgId);
    expect(again.ok && again.preview).toMatchObject({ adds: [], changes: [], leavers: [] });
    await checkDirectories(db);
    expect(await disconnectDirectory(db, who.orgId)).toBe("microsoft");
  });

  it("is only there in demo mode", async () => {
    await syncBundledTemplates(db);
    const who = await visitor();
    await connectDemoDirectory(db, who);
    vi.stubEnv("DEMO_MODE", "");
    vi.stubEnv("DIRECTORY_MICROSOFT_CLIENT_ID", "id");
    vi.stubEnv("DIRECTORY_MICROSOFT_CLIENT_SECRET", "secret");
    vi.stubEnv("DIRECTORY_MICROSOFT_TENANT_ID", "contoso.onmicrosoft.com");
    expect(await openDirectory(db, who.orgId)).toEqual({ ok: false, reason: "not-set-up" });
    const other = await visitor();
    expect(await connectDemoDirectory(db, other)).toBe(false);
    expect(await db.select().from(directoryConnection).where(and(eq(directoryConnection.orgId, other.orgId)))).toEqual([]);
  });

  it("never reads a real connection's directory in demo mode", async () => {
    await syncBundledTemplates(db);
    const who = await visitor();
    await db.insert(directoryConnection).values({ orgId: who.orgId, provider: "google", directoryOrgId: "C01", refreshTokenEncrypted: "x", departments: ["Sales"] });
    expect(await openDirectory(db, who.orgId)).toEqual({ ok: false, reason: "not-set-up" });
  });
});
