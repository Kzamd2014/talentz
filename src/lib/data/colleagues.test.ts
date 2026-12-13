/**
 * Colleagues and roles against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { colleagueInvite, organization, session, user } from "@/db/schema";
import { hashToken } from "@/lib/invites/token";
import {
  acceptColleagueInvite,
  cancelColleagueInvite,
  inviteColleague,
  listColleagues,
  lookUpColleagueInvite,
  makeOwner,
  removeColleague,
} from "./colleagues";
import { createOrganizationForUser } from "./organizations";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("colleagues (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@colleagues.test`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  async function newUser(name: string) {
    const id = crypto.randomUUID();
    await db.insert(user).values({ id, name: "", email: mail(name) });
    userIds.push(id);
    return id;
  }
  async function newOrg(name: string) {
    const owner = await newUser(name);
    const orgId = await createOrganizationForUser(db, owner, `Org ${name}`);
    orgIds.push(orgId);
    return { owner, orgId };
  }
  async function join(orgId: string, owner: string, name: string, role: "practitioner" | "manager" = "practitioner") {
    const invite = await inviteColleague(db, orgId, owner, mail(name), role);
    if (!invite.ok) throw new Error(invite.reason);
    const accepted = await acceptColleagueInvite(db, invite.token);
    if (!accepted.ok) throw new Error(accepted.reason);
    const [row] = await db.select().from(user).where(eq(user.email, mail(name)));
    userIds.push(row.id);
    return row.id;
  }

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    await db.delete(user).where(inArray(user.email, [mail("a"), mail("b"), mail("c"), mail("d"), mail("e"), mail("f"), mail("g"), mail("h")]));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  it("makes the person who creates an organization its owner", async () => {
    const { owner, orgId } = await newOrg("a");
    expect((await listColleagues(db, orgId)).members).toEqual([{ id: owner, email: mail("a"), role: "owner" }]);
  });

  it("invites by email with a hashed, single-use, expiring link, and the colleague joins as a practitioner", async () => {
    const { owner, orgId } = await newOrg("b");
    const invite = await inviteColleague(db, orgId, owner, `  ${mail("c").toUpperCase()} `);
    if (!invite.ok) throw new Error(invite.reason);
    expect(invite).toMatchObject({ email: mail("c"), orgName: "Org b" });
    const [stored] = await db.select().from(colleagueInvite).where(eq(colleagueInvite.organizationId, orgId));
    expect(stored.tokenHash).toBe(hashToken(invite.token));
    expect(JSON.stringify(stored)).not.toContain(invite.token);
    expect((await listColleagues(db, orgId)).invites).toEqual([expect.objectContaining({ email: mail("c") })]);

    expect(await lookUpColleagueInvite(db, invite.token)).toEqual({ state: "ok", email: mail("c"), orgName: "Org b", role: "practitioner" });
    expect(await acceptColleagueInvite(db, invite.token)).toEqual({ ok: true, email: mail("c"), orgId, userId: expect.any(String), role: "practitioner" });
    expect(await acceptColleagueInvite(db, invite.token)).toEqual({ ok: false, reason: "used" });
    expect(await lookUpColleagueInvite(db, invite.token)).toEqual({ state: "used" });

    const { members, invites } = await listColleagues(db, orgId);
    expect(members.map((m) => [m.email, m.role])).toEqual([
      [mail("b"), "owner"],
      [mail("c"), "practitioner"],
    ]);
    expect(invites).toEqual([]);
    userIds.push(members[1].id);
  });

  it("refuses expired and made-up links", async () => {
    const { owner, orgId } = await newOrg("d");
    const invite = await inviteColleague(db, orgId, owner, mail("e"));
    if (!invite.ok) throw new Error(invite.reason);
    await db.update(colleagueInvite).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(colleagueInvite.organizationId, orgId));
    expect(await lookUpColleagueInvite(db, invite.token)).toEqual({ state: "expired" });
    expect(await acceptColleagueInvite(db, invite.token)).toEqual({ ok: false, reason: "expired" });
    expect(await acceptColleagueInvite(db, "a".repeat(43))).toEqual({ ok: false, reason: "invalid" });
    expect(await acceptColleagueInvite(db, "nonsense")).toEqual({ ok: false, reason: "invalid" });
    const [row] = await db.select().from(user).where(eq(user.email, mail("e")));
    expect(row).toBeUndefined();
  });

  it("can't add someone already in another organization, at invite time or when they accept", async () => {
    const first = await newOrg("f");
    const second = await newOrg("g");
    expect(await inviteColleague(db, first.orgId, first.owner, mail("g"))).toEqual({ ok: false, reason: "other-org" });
    expect(await inviteColleague(db, first.orgId, first.owner, mail("f"))).toEqual({ ok: false, reason: "already-member" });
    expect(await inviteColleague(db, first.orgId, first.owner, "not an email")).toEqual({ ok: false, reason: "invalid-email" });

    // Invited while free, then joined another organization before accepting.
    const invite = await inviteColleague(db, first.orgId, first.owner, mail("h"));
    if (!invite.ok) throw new Error(invite.reason);
    await join(second.orgId, second.owner, "h");
    expect(await lookUpColleagueInvite(db, invite.token)).toMatchObject({ state: "other-org" });
    expect(await acceptColleagueInvite(db, invite.token)).toEqual({ ok: false, reason: "other-org" });
    const [h] = await db.select().from(user).where(eq(user.email, mail("h")));
    expect(h.organizationId).toBe(second.orgId);
  });

  it("only owners can invite, remove, promote or withdraw invites", async () => {
    const { owner, orgId } = await newOrg(`own-${run}`);
    const member = await join(orgId, owner, `mem-${run}`);
    const other = await join(orgId, owner, `oth-${run}`);
    expect(await inviteColleague(db, orgId, member, mail(`x-${run}`))).toEqual({ ok: false, reason: "not-owner" });
    expect(await removeColleague(db, orgId, member, other)).toBe("not-owner");
    expect(await makeOwner(db, orgId, member, member)).toBe("not-owner");
    const invite = await inviteColleague(db, orgId, owner, mail(`y-${run}`));
    if (!invite.ok) throw new Error(invite.reason);
    const [pending] = (await listColleagues(db, orgId)).invites;
    expect(await cancelColleagueInvite(db, orgId, member, pending.id)).toBeNull();
    // An owner of another organization has no say here.
    const outsider = await newOrg(`out-${run}`);
    expect(await removeColleague(db, orgId, outsider.owner, other)).toBe("not-owner");
    expect(await removeColleague(db, outsider.orgId, outsider.owner, other)).toBe("not-found");
    expect(await makeOwner(db, outsider.orgId, outsider.owner, other)).toBe("not-found");
    expect(await cancelColleagueInvite(db, outsider.orgId, outsider.owner, pending.id)).toBeNull();

    expect(await cancelColleagueInvite(db, orgId, owner, pending.id)).toBe(mail(`y-${run}`));
    expect(await lookUpColleagueInvite(db, invite.token)).toEqual({ state: "invalid" });
  });

  it("removes a member, who loses access on their next request, and always keeps an owner", async () => {
    const { owner, orgId } = await newOrg(`r1-${run}`);
    const member = await join(orgId, owner, `r2-${run}`);
    await db.insert(session).values({ id: crypto.randomUUID(), token: crypto.randomUUID(), userId: member, expiresAt: new Date(Date.now() + 86_400_000) });

    expect(await removeColleague(db, orgId, owner, owner)).toBe("self");
    expect(await removeColleague(db, orgId, owner, member)).toBe("ok");
    const [gone] = await db.select().from(user).where(eq(user.id, member));
    expect(gone.organizationId).toBeNull();
    expect(gone.organizationRole).toBeNull();
    expect(await db.select().from(session).where(eq(session.userId, member))).toEqual([]);

    // Two owners: either can remove the other, but not the last one.
    const second = await join(orgId, owner, `r3-${run}`);
    expect(await makeOwner(db, orgId, owner, second)).toBe("ok");
    expect(await removeColleague(db, orgId, second, owner)).toBe("ok");
    expect(await removeColleague(db, orgId, second, second)).toBe("self");
    expect((await listColleagues(db, orgId)).members).toEqual([expect.objectContaining({ id: second, role: "owner" })]);
  });

  it("invites a manager, who joins as a manager and can't be made an owner or invite anyone", async () => {
    const { owner, orgId } = await newOrg(`m1-${run}`);
    expect(await inviteColleague(db, orgId, owner, mail(`m0-${run}`), "owner")).toEqual({ ok: false, reason: "invalid-role" });
    expect(await inviteColleague(db, orgId, owner, mail(`m0-${run}`), "admin")).toEqual({ ok: false, reason: "invalid-role" });

    const invite = await inviteColleague(db, orgId, owner, mail(`m2-${run}`), "manager");
    if (!invite.ok) throw new Error(invite.reason);
    expect((await listColleagues(db, orgId)).invites).toEqual([expect.objectContaining({ email: mail(`m2-${run}`), role: "manager" })]);
    expect(await lookUpColleagueInvite(db, invite.token)).toMatchObject({ state: "ok", role: "manager" });
    const accepted = await acceptColleagueInvite(db, invite.token);
    if (!accepted.ok) throw new Error(accepted.reason);
    userIds.push(accepted.userId);
    expect(accepted.role).toBe("manager");
    const [row] = await db.select().from(user).where(eq(user.id, accepted.userId));
    expect(row.organizationRole).toBe("manager");

    expect(await makeOwner(db, orgId, owner, accepted.userId)).toBe("manager");
    expect(await inviteColleague(db, orgId, accepted.userId, mail(`m3-${run}`))).toEqual({ ok: false, reason: "not-owner" });
    expect(await removeColleague(db, orgId, accepted.userId, owner)).toBe("not-owner");
    // Owners can still remove a manager.
    expect(await removeColleague(db, orgId, owner, accepted.userId)).toBe("ok");
  });

  it("keeps an owner when two owners remove each other at the same moment", async () => {
    const { owner, orgId } = await newOrg(`race1-${run}`);
    const second = await join(orgId, owner, `race2-${run}`);
    await makeOwner(db, orgId, owner, second);
    const results = await Promise.all([removeColleague(db, orgId, owner, second), removeColleague(db, orgId, second, owner)]);
    expect(results.filter((r) => r === "ok")).toHaveLength(1);
    expect(results).toContain("not-owner");
    const { members } = await listColleagues(db, orgId);
    expect(members).toEqual([expect.objectContaining({ role: "owner" })]);
  });
});
