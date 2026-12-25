/**
 * The daily look at each connected staff directory, against a real Postgres
 * (skipped without DATABASE_URL; runs in CI). The provider is faked.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { directoryConnection, managerTeam, organization, person, team, user } from "@/db/schema";
import { encryptSecret } from "@/lib/ai/crypto";
import { getConnection } from "./directory";
import { checkDirectories, getDirectoryNotice } from "./directory-check";
import { applyDirectory, reviewDirectory } from "./directory-people";
import { setPseudonymous } from "./pseudonyms";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("daily directory check (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const orgIds: string[] = [];
  const userIds: string[] = [];
  const someone = (id: string, over = {}) => ({
    id,
    displayName: `Person ${id}`,
    mail: `${id}-${run}@dircheck.test`,
    department: "Wards",
    jobTitle: "Nurse",
    accountEnabled: true,
    userType: "Member",
    ...over,
  });
  type Answer = ReturnType<typeof someone>[] | "ended" | "down" | "not-admin";
  /** Each organization's saved key is its id, so one stand-in can answer for all of them. */
  const microsoft = (answers: Record<string, Answer>) =>
    vi.fn<typeof fetch>(async (input, init) => {
      if (String(input).endsWith("/token")) {
        const key = (init!.body as URLSearchParams).get("refresh_token")!;
        if (answers[key] === "ended") return Response.json({ error: "invalid_grant" }, { status: 400 });
        if (!answers[key] || answers[key] === "down") throw new Error("offline");
        return Response.json({ access_token: key, scope: "https://graph.microsoft.com/User.Read.All" });
      }
      const answer = answers[new Headers(init!.headers).get("authorization")!.slice(7)];
      return answer === "not-admin" ? Response.json({}, { status: 403 }) : Response.json({ value: answer });
    });

  async function newOrg(departments: string[] | null = ["Wards"]) {
    const [{ id: orgId }] = await db.insert(organization).values({ name: "Directory check" }).returning();
    orgIds.push(orgId);
    const userId = crypto.randomUUID();
    await db.insert(user).values({ id: userId, name: "", email: `${userId}@dircheck.test`, organizationId: orgId, organizationRole: "owner" });
    userIds.push(userId);
    await db.insert(directoryConnection).values({
      orgId,
      provider: "microsoft",
      directoryOrgId: "contoso.onmicrosoft.com",
      refreshTokenEncrypted: encryptSecret(orgId),
      departments,
    });
    return { orgId, userId };
  }
  const NOTHING = { adds: false, changes: false, unclear: [], leavers: [], allLeavers: false, managerLinks: [] };
  async function apply(who: { orgId: string; userId: string }, people: ReturnType<typeof someone>[], over = {}) {
    const fetcher = microsoft({ [who.orgId]: people });
    const review = await reviewDirectory(db, who.orgId, undefined, fetcher);
    if (!review.ok) throw new Error(review.reason);
    const r = await applyDirectory(db, who, { ...NOTHING, ...over, fingerprint: review.fingerprint! }, fetcher);
    if (!r.ok) throw new Error(r.reason);
  }
  const DAY = 86_400_000;
  /** Only this test's organizations. */
  const check = (answers: Record<string, Answer>, days = 0) =>
    checkDirectories(db, { fetcher: microsoft(answers), now: new Date(Date.now() + days * DAY), orgIds: Object.keys(answers) });
  const waiting = async (orgId: string) => (await getConnection(db, orgId))?.waiting;

  beforeEach(() => {
    vi.stubEnv("DIRECTORY_MICROSOFT_CLIENT_ID", "ms-id");
    vi.stubEnv("DIRECTORY_MICROSOFT_CLIENT_SECRET", "ms-secret");
    vi.stubEnv("DIRECTORY_MICROSOFT_TENANT_ID", "contoso.onmicrosoft.com");
  });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  it("counts new people, changes and possible leavers, and changes no person or team", async () => {
    const who = await newOrg();
    await apply(who, [someone("a"), someone("b"), someone("c")], { adds: true });
    const everything = async () => [
      await db.select().from(person).where(eq(person.orgId, who.orgId)).orderBy(person.email),
      await db.select().from(team).where(eq(team.orgId, who.orgId)),
      await db.select({ teamId: managerTeam.teamId, userId: managerTeam.userId }).from(managerTeam).innerJoin(team, eq(team.id, managerTeam.teamId)).where(eq(team.orgId, who.orgId)),
    ];
    const before = await everything();
    const later = [someone("a", { jobTitle: "Matron" }), someone("b", { department: "Finance" }), someone("d"), someone("room", { jobTitle: null, department: "Wards" })];
    expect(await check({ [who.orgId]: later }, 1)).toEqual({ checked: 1, failed: 0 });
    expect(await everything()).toEqual(before);
    // d and the room are new; a changed; b moved away and c has gone.
    expect(await waiting(who.orgId)).toEqual({ added: 2, changed: 1, left: 2 });
    expect(await getDirectoryNotice(db, who.orgId)).toEqual({ kind: "review", people: 5 });
    // Only numbers are stored.
    const stored = JSON.stringify(await db.select().from(directoryConnection).where(eq(directoryConnection.orgId, who.orgId)));
    expect(stored).not.toMatch(/Person|dircheck\.test|Matron|Finance/);
  });

  it("stops counting what an owner decided to leave, until something else changes", async () => {
    const who = await newOrg();
    await apply(who, [someone("a"), someone("b")], { adds: true });
    const left = [someone("a")];
    await check({ [who.orgId]: left }, 1);
    expect(await getDirectoryNotice(db, who.orgId)).toEqual({ kind: "review", people: 1 });
    // Looking isn't deciding.
    await reviewDirectory(db, who.orgId, undefined, microsoft({ [who.orgId]: left }));
    expect(await getDirectoryNotice(db, who.orgId)).toEqual({ kind: "review", people: 1 });
    await apply(who, left);
    expect(await getDirectoryNotice(db, who.orgId)).toBeNull();
    await check({ [who.orgId]: left }, 3);
    expect(await getDirectoryNotice(db, who.orgId)).toBeNull();
    await check({ [who.orgId]: [someone("a"), someone("c")] }, 5);
    expect(await getDirectoryNotice(db, who.orgId)).toEqual({ kind: "review", people: 2 });
  });

  it("asks for a reconnect when access has ended or the account lost its rights", async () => {
    const ended = await newOrg();
    const demoted = await newOrg();
    expect(await check({ [ended.orgId]: "ended", [demoted.orgId]: "not-admin" }, 1)).toEqual({ checked: 0, failed: 2 });
    expect(await getDirectoryNotice(db, ended.orgId)).toEqual({ kind: "reconnect", provider: "microsoft" });
    expect(await getDirectoryNotice(db, demoted.orgId)).toEqual({ kind: "reconnect", provider: "microsoft" });
    expect(await getConnection(db, demoted.orgId)).toMatchObject({ problem: "not-admin" });
    // Ended ones aren't tried again until someone reconnects.
    const again = microsoft({ [ended.orgId]: "ended" });
    await checkDirectories(db, { fetcher: again, now: new Date(Date.now() + 3 * DAY), orgIds: [ended.orgId] });
    expect(again).not.toHaveBeenCalled();
  });

  it("carries on past an organization that fails, keeping its last numbers", async () => {
    const bad = await newOrg();
    const good = await newOrg();
    await check({ [bad.orgId]: [someone("a")] }, 1);
    expect(await check({ [bad.orgId]: "down", [good.orgId]: [someone("a"), someone("b")] }, 3)).toEqual({ checked: 1, failed: 1 });
    expect(await getConnection(db, bad.orgId)).toMatchObject({ problem: "failed", waiting: { added: 1 } });
    expect(await getDirectoryNotice(db, good.orgId)).toEqual({ kind: "review", people: 2 });
    expect(await getConnection(db, good.orgId)).toMatchObject({ problem: null });
  });

  it("checks each directory once a day at most, and only after departments are chosen", async () => {
    const who = await newOrg();
    const fresh = await newOrg(null);
    const answers = { [who.orgId]: [someone("a")], [fresh.orgId]: [someone("a")] };
    // Two servers starting at the same moment.
    const both = await Promise.all([check(answers, 1), check(answers, 1)]);
    expect(both.reduce((n, r) => n + r.checked, 0)).toBe(1);
    expect(await check(answers, 1.2)).toEqual({ checked: 0, failed: 0 });
    expect(await check(answers, 2)).toEqual({ checked: 1, failed: 0 });
    expect(await getDirectoryNotice(db, fresh.orgId)).toBeNull();
  });

  it("starts no more once its time is up, and takes the longest waiting first next time", async () => {
    const one = await newOrg();
    const two = await newOrg();
    const answers = { [one.orgId]: [someone("a")], [two.orgId]: [someone("a")] };
    await check({ [one.orgId]: [someone("a")] }, 0);
    const slow = microsoft(answers);
    const now = new Date(Date.now() + 2 * DAY);
    expect(await checkDirectories(db, { fetcher: slow, now, orgIds: [one.orgId, two.orgId], atOnce: 1, budget: 0 })).toEqual({ checked: 1, failed: 0 });
    expect((await getConnection(db, two.orgId))?.checkedAt).toEqual(now);
    expect((await getConnection(db, one.orgId))?.checkedAt).not.toEqual(now);
  });

  it("doesn't bring back numbers an owner dealt with while it was reading", async () => {
    const who = await newOrg();
    const good = microsoft({ [who.orgId]: [someone("a")] });
    const racing = vi.fn<typeof fetch>(async (input, init) => {
      const answer = await good(input, init);
      if (!String(input).endsWith("/token")) await apply(who, [someone("a")], { adds: true });
      return answer;
    });
    await checkDirectories(db, { fetcher: racing, now: new Date(Date.now() - DAY), orgIds: [who.orgId] });
    expect(await getDirectoryNotice(db, who.orgId)).toBeNull();
  });

  it("counts the same in pseudonymous mode as the preview shows, without pointing at office locations", async () => {
    const who = await newOrg();
    await apply(who, [someone("a"), someone("b")], { adds: true });
    await setPseudonymous(db, who.orgId, who.userId, true);
    await check({ [who.orgId]: [someone("a", { officeLocation: "York" }), someone("b", { jobTitle: "Matron" }), someone("c")] }, 1);
    expect(await waiting(who.orgId)).toEqual({ added: 1, changed: 1, left: 0 });
  });

  it("finishes the others while one directory hangs", async () => {
    const stuck = await newOrg();
    const good = await newOrg();
    const answers = microsoft({ [good.orgId]: [someone("a")] });
    let release = () => {};
    const hang = new Promise<void>((resolve) => (release = resolve));
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      if ((init?.body as URLSearchParams | undefined)?.get("refresh_token") === stuck.orgId) {
        await hang;
        throw new Error("timed out");
      }
      return answers(input, init);
    });
    const running = checkDirectories(db, { fetcher, orgIds: [stuck.orgId, good.orgId] });
    await vi.waitFor(async () => expect(await getDirectoryNotice(db, good.orgId)).toEqual({ kind: "review", people: 1 }));
    release();
    expect(await running).toEqual({ checked: 1, failed: 1 });
  });

  it("drops an old check's answer after a reconnect, and an old review's after an apply", async () => {
    const who = await newOrg();
    // Reconnecting clears the last check, as finishConnection does.
    const demoted = vi.fn<typeof fetch>(async (input, init) => {
      if (!String(input).endsWith("/token")) await db.update(directoryConnection).set({ checkedAt: null, problem: null }).where(eq(directoryConnection.orgId, who.orgId));
      return microsoft({ [who.orgId]: "not-admin" })(input, init);
    });
    await checkDirectories(db, { fetcher: demoted, orgIds: [who.orgId] });
    expect(await getConnection(db, who.orgId)).toMatchObject({ problem: null, checkedAt: null });

    const slow = vi.fn<typeof fetch>(async (input, init) => {
      if (!String(input).endsWith("/token")) await apply(who, [someone("a")], { adds: true });
      return microsoft({ [who.orgId]: [someone("a"), someone("old")] })(input, init);
    });
    await reviewDirectory(db, who.orgId, undefined, slow);
    expect(await getDirectoryNotice(db, who.orgId)).toBeNull();
  });

  it("asks for a reconnect when the staff list itself refuses the key", async () => {
    const who = await newOrg();
    await db.update(directoryConnection).set({ problem: "ended" }).where(eq(directoryConnection.orgId, who.orgId));
    expect(await getDirectoryNotice(db, who.orgId)).toEqual({ kind: "reconnect", provider: "microsoft" });
  });
});
