// @vitest-environment node
/**
 * Company sign-in's rules about accounts, against a real Postgres (skipped
 * without DATABASE_URL; runs in CI). What the service says is made up here;
 * src/lib/sso/oidc.test.ts checks how its replies are proved.
 */
import { and, eq, inArray, like } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { colleagueInvite, companyConnection, companyIdentity, organization, organizationDomain, user } from "@/db/schema";
import type { Claims } from "@/lib/sso/oidc";
import { inviteColleague, removeColleague } from "./colleagues";
import { addDomain, listDomains, recheckDomains, removeDomain, verifyDomain } from "./domains";
import { companyCoverage, mustUseCompanySignIn } from "./company-required";
import {
  anyCompanySignIn,
  finishTrial,
  getCompanySignIn,
  removeCompanySignIn,
  requireCompanySignIn,
  saveCompanySignIn,
  serviceForEmail,
  serviceForTrial,
  settleCompanySignIn,
  switchCompanySignIn,
  unlinkCompanySignIn,
} from "./company-sign-in";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("company sign-in (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const domainA = `a-${run}.example`;
  const domainB = `b-${run}.example`;
  const settings = { issuer: "https://acme.okta.com", clientId: "client-1", clientSecret: "secret-1" };
  let ana = { userId: "", orgId: "" };
  let pat = { userId: "", orgId: "" };
  let bo = { userId: "", orgId: "" };

  async function person(orgId: string | null, email: string, role: "owner" | "practitioner" | "manager" | null) {
    const id = crypto.randomUUID();
    await db.insert(user).values({ id, name: "", email, organizationId: orgId, organizationRole: role });
    return { userId: id, orgId: orgId ?? "" };
  }
  const claims = (over: Partial<Claims> = {}): Claims => ({ issuer: settings.issuer, subject: "sub-pat", email: `pat@${domainA}`, emailVerified: undefined, hostedDomain: undefined, guest: false, ...over });
  const cleanUp = async () => {
    await db.delete(user).where(like(user.email, `%${run}.example`));
    await db.delete(organization).where(like(organization.name, `Company % ${run}`));
  };

  beforeAll(() => cleanUp());
  beforeEach(async () => {
    await cleanUp();
    const [a, b] = await db.insert(organization).values([{ name: `Company A ${run}` }, { name: `Company B ${run}` }]).returning();
    ana = await person(a.id, `ana@${domainA}`, "owner");
    pat = await person(a.id, `pat@${domainA}`, "practitioner");
    bo = await person(b.id, `bo@${domainB}`, "owner");
    await db.insert(organizationDomain).values([
      { orgId: a.id, domain: domainA, proof: "x", verifiedAt: new Date() },
      { orgId: b.id, domain: domainB, proof: "y", verifiedAt: new Date() },
    ]);
  });
  afterAll(async () => {
    if (!hasDb) return;
    await cleanUp();
    await client.end();
  });

  /** Saved, tried and turned on. */
  async function on(who = ana) {
    expect(await saveCompanySignIn(db, who, settings)).toEqual({ ok: true });
    const service = (await serviceForTrial(db, who.orgId))!;
    await db.update(companyConnection).set({ testedAt: new Date() }).where(eq(companyConnection.orgId, who.orgId));
    expect(await switchCompanySignIn(db, who, true)).toBe("ok");
    return service;
  }

  it("is off until saved, tried and turned on, and any change turns it off again", async () => {
    expect(await getCompanySignIn(db, ana.orgId)).toBeNull();
    expect(await switchCompanySignIn(db, ana, true)).toBe("not-set-up");
    await saveCompanySignIn(db, ana, settings);
    expect(await switchCompanySignIn(db, ana, true)).toBe("not-tested");
    expect(await serviceForEmail(db, `pat@${domainA}`)).toBeNull();
    const service = (await serviceForTrial(db, ana.orgId))!;
    expect(await settleCompanySignIn(db, service, claims())).toEqual({ ok: false, reason: "changed" });
    expect(await finishTrial(db, ana, service, claims({ email: `ana@${domainA}` }))).toEqual({ ok: true, email: `ana@${domainA}` });
    expect(await db.$count(companyIdentity, eq(companyIdentity.orgId, ana.orgId))).toBe(0);
    expect(await switchCompanySignIn(db, ana, true)).toBe("ok");
    expect(await serviceForEmail(db, `PAT@${domainA}`)).toMatchObject({ orgId: ana.orgId, clientSecret: "secret-1" });
    expect(await anyCompanySignIn(db)).toBe(true);

    await saveCompanySignIn(db, ana, { ...settings, clientSecret: "secret-2" });
    expect(await getCompanySignIn(db, ana.orgId)).toMatchObject({ enabled: false, testedAt: null });
    // A sign-in or trial begun before the change can't finish after it.
    expect(await settleCompanySignIn(db, service, claims())).toEqual({ ok: false, reason: "changed" });
    expect(await finishTrial(db, ana, service, claims())).toEqual({ ok: false, reason: "changed" });
  });

  it("never shows the secret, and only keeps it for the same service and client", async () => {
    await saveCompanySignIn(db, ana, settings);
    const [row] = await db.select().from(companyConnection).where(eq(companyConnection.orgId, ana.orgId));
    expect(row.clientSecretEncrypted).not.toContain("secret-1");
    expect(JSON.stringify(await getCompanySignIn(db, ana.orgId))).not.toMatch(/secret/i);
    expect(await saveCompanySignIn(db, ana, { ...settings, clientSecret: "" })).toEqual({ ok: true });
    expect(await serviceForTrial(db, ana.orgId)).toMatchObject({ clientSecret: "secret-1" });
    expect(await saveCompanySignIn(db, ana, { ...settings, issuer: "https://evil.example", clientSecret: "" })).toEqual({ ok: false, reason: "secret-needed" });
    expect(await saveCompanySignIn(db, ana, { ...settings, clientId: "other", clientSecret: " " })).toEqual({ ok: false, reason: "secret-needed" });
    expect(await saveCompanySignIn(db, ana, { ...settings, issuer: "http://acme.okta.com" })).toEqual({ ok: false, reason: "bad-issuer" });
    expect(await saveCompanySignIn(db, ana, { ...settings, issuer: "https://login.microsoftonline.com/common/v2.0" })).toEqual({ ok: false, reason: "shared-issuer" });
    expect(await saveCompanySignIn(db, ana, { ...settings, clientId: "" })).toEqual({ ok: false, reason: "bad-client-id" });
    expect(await saveCompanySignIn(db, ana, { ...settings, clientSecret: "two words" })).toEqual({ ok: false, reason: "bad-secret" });
  });

  it("is for owners of that organization only", async () => {
    const service = await on();
    for (const who of [pat, { userId: bo.userId, orgId: ana.orgId }]) {
      expect(await saveCompanySignIn(db, who, settings)).toEqual({ ok: false, reason: "not-owner" });
      expect(await switchCompanySignIn(db, who, false)).toBe("not-owner");
      expect(await removeCompanySignIn(db, who)).toBe(false);
      expect(await unlinkCompanySignIn(db, who)).toBe(false);
      expect(await finishTrial(db, who, service, claims())).toEqual({ ok: false, reason: "changed" });
    }
    expect(await finishTrial(db, bo, service, claims())).toEqual({ ok: false, reason: "changed" });
    expect(await getCompanySignIn(db, ana.orgId)).toMatchObject({ enabled: true });
  });

  it("opens a colleague's own account, and after that goes by the service's lasting id", async () => {
    const service = await on();
    expect(await settleCompanySignIn(db, service, claims())).toEqual({ ok: true, userId: pat.userId, email: `pat@${domainA}`, joined: false });
    // A new address at the service (even an owner's) still opens the same person's account.
    expect(await settleCompanySignIn(db, service, claims({ email: `ana@${domainA}` }))).toMatchObject({ ok: true, userId: pat.userId });
    // Someone else who takes over the address doesn't get the account.
    expect(await settleCompanySignIn(db, service, claims({ subject: "sub-new" }))).toEqual({ ok: false, reason: "different-person" });
    expect(await unlinkCompanySignIn(db, ana)).toBe(true);
    expect(await settleCompanySignIn(db, service, claims({ subject: "sub-new" }))).toMatchObject({ ok: true, userId: pat.userId });
    // Another client at the service gives people other ids, so links go with the old settings.
    await saveCompanySignIn(db, ana, { ...settings, clientId: "client-2" });
    expect(await db.$count(companyIdentity, eq(companyIdentity.orgId, ana.orgId))).toBe(0);
  });

  it("believes a service only about its own organization's proved domains", async () => {
    const service = await on();
    const refused = { ok: false, reason: "other-domain" };
    // Another organization's domain, an owner there, a subdomain, and a stranger's domain.
    for (const email of [`bo@${domainB}`, `pat@hr.${domainA}`, "pat@gmail.com"]) {
      expect(await settleCompanySignIn(db, service, claims({ email }))).toEqual(refused);
      expect(await finishTrial(db, ana, service, claims({ email }))).toEqual(refused);
    }
    await db.update(organizationDomain).set({ verifiedAt: null }).where(eq(organizationDomain.domain, domainA));
    expect(await settleCompanySignIn(db, service, claims())).toEqual(refused);
    expect(await serviceForEmail(db, `pat@${domainA}`)).toBeNull();
    expect(await db.$count(companyIdentity, eq(companyIdentity.orgId, ana.orgId))).toBe(0);
  });

  it("refuses an address that is missing, odd, unconfirmed, a guest's, or from an ordinary Google account", async () => {
    const service = await on();
    for (const email of [undefined, "", 7, ["pat"], "pat", `pat@${domainA}.`]) expect(await settleCompanySignIn(db, service, claims({ email })), String(email)).toEqual({ ok: false, reason: "no-email" });
    const google = "https://accounts.google.com";
    for (const over of [{ emailVerified: false }, { emailVerified: "false" }, { guest: true }, { issuer: google }, { issuer: google, hostedDomain: domainB }]) {
      expect(await settleCompanySignIn(db, service, claims(over)), JSON.stringify(over)).toEqual({ ok: false, reason: "unconfirmed" });
    }
    for (const subject of ["", "a\u0000b", "x".repeat(501)]) expect(await settleCompanySignIn(db, service, claims({ subject }))).toMatchObject({ ok: false });
    expect(await settleCompanySignIn(db, service, claims({ issuer: google, hostedDomain: domainA, emailVerified: true }))).toMatchObject({ ok: true });
  });

  it("never opens or takes an account in another organization, even at a proved domain", async () => {
    const service = await on();
    const cy = await person(bo.orgId, `cy@${domainA}`, "practitioner");
    expect(await settleCompanySignIn(db, service, claims({ subject: "cy", email: `cy@${domainA}` }))).toEqual({ ok: false, reason: "other-org" });
    // Nor someone with an account but no organization, unless an owner invited them.
    const dee = await person(null, `dee@${domainA}`, null);
    expect(await settleCompanySignIn(db, service, claims({ subject: "dee", email: `dee@${domainA}` }))).toEqual({ ok: false, reason: "no-account" });
    expect(await settleCompanySignIn(db, service, claims({ subject: "new", email: `new@${domainA}` }))).toEqual({ ok: false, reason: "no-account" });
    const rows = await db.select({ id: user.id, orgId: user.organizationId }).from(user).where(inArray(user.id, [cy.userId, dee.userId]));
    expect(Object.fromEntries(rows.map((r) => [r.id, r.orgId]))).toEqual({ [cy.userId]: bo.orgId, [dee.userId]: null });
    expect(await db.$count(user, eq(user.email, `new@${domainA}`))).toBe(0);
  });

  it("lets someone invited join in the invited role, once", async () => {
    const service = await on();
    const email = `new@${domainA}`;
    // An invite from another organization isn't this one's to use.
    await inviteColleague(db, bo.orgId, bo.userId, email, "practitioner");
    expect(await settleCompanySignIn(db, service, claims({ subject: "new", email }))).toEqual({ ok: false, reason: "no-account" });
    await inviteColleague(db, ana.orgId, ana.userId, email, "manager");
    const [first, second] = await Promise.all([1, 2].map(() => settleCompanySignIn(db, service, claims({ subject: "new", email }))));
    expect([first, second].every((r) => r.ok)).toBe(true);
    const [joined] = await db.select().from(user).where(eq(user.email, email));
    expect(joined).toMatchObject({ organizationId: ana.orgId, organizationRole: "manager", emailVerified: true });
    const [invite] = await db.select().from(colleagueInvite).where(and(eq(colleagueInvite.email, email), eq(colleagueInvite.organizationId, ana.orgId)));
    expect(invite.accepted).toBe(true);

    // An invite that has run out doesn't count.
    await inviteColleague(db, ana.orgId, ana.userId, `late@${domainA}`);
    await db.update(colleagueInvite).set({ expiresAt: new Date(0) }).where(eq(colleagueInvite.email, `late@${domainA}`));
    expect(await settleCompanySignIn(db, service, claims({ subject: "late", email: `late@${domainA}` }))).toEqual({ ok: false, reason: "no-account" });
  });

  it("never blocks an owner's change for good, or is blocked by one, when both happen at once", async () => {
    for (let round = 0; round < 15; round++) {
      const service = await on();
      const email = `both${round}@${domainA}`;
      await inviteColleague(db, ana.orgId, ana.userId, email);
      const [settled] = await Promise.all([
        settleCompanySignIn(db, service, claims({ subject: `both-${round}`, email })),
        saveCompanySignIn(db, ana, { ...settings, clientId: `client-${round}` }),
        unlinkCompanySignIn(db, ana),
      ]);
      expect(settled.ok || settled.reason === "changed").toBe(true);
    }
  });

  it("stops a colleague who was removed, and forgets their link", async () => {
    const service = await on();
    await settleCompanySignIn(db, service, claims());
    expect(await removeColleague(db, ana.orgId, ana.userId, pat.userId)).toBe("ok");
    expect(await db.$count(companyIdentity, eq(companyIdentity.orgId, ana.orgId))).toBe(0);
    expect(await settleCompanySignIn(db, service, claims())).toEqual({ ok: false, reason: "no-account" });
  });

  it("can be required of people at proved domains, never of owners, others or another organization", async () => {
    expect(await requireCompanySignIn(db, ana, true)).toBe("not-on");
    await on();
    expect(await requireCompanySignIn(db, pat, true)).toBe("not-owner");
    expect(await requireCompanySignIn(db, { userId: bo.userId, orgId: ana.orgId }, true)).toBe("not-owner");
    const must = (email: string) => mustUseCompanySignIn(db, email);
    await person(ana.orgId, `max@${domainA}`, "manager");
    await person(ana.orgId, `old@${domainA}`, null);
    await person(ana.orgId, `sub@hr.${domainA}`, "practitioner");
    await person(ana.orgId, `eve@${domainB}`, "practitioner");
    await person(bo.orgId, `cy@${domainA}`, "practitioner");
    await person(null, `dee@${domainA}`, null);
    expect(await must(`pat@${domainA}`)).toBe(false);
    expect(await requireCompanySignIn(db, ana, true)).toBe("ok");
    for (const email of [`pat@${domainA}`, ` PAT@${domainA}`, `max@${domainA}`, `old@${domainA}`]) expect(await must(email), email).toBe(true);
    for (const email of [`ana@${domainA}`, `sub@hr.${domainA}`, `eve@${domainB}`, `cy@${domainA}`, `dee@${domainA}`, `bo@${domainB}`, `nobody@${domainA}`]) expect(await must(email), email).toBe(false);
    expect(await companyCoverage(db, ana.orgId)).toEqual({ covered: 3, unused: 3, outside: [`eve@${domainB}`, `sub@hr.${domainA}`], owners: 1 });
    await settleCompanySignIn(db, (await serviceForEmail(db, `pat@${domainA}`))!, claims());
    expect(await companyCoverage(db, ana.orgId)).toMatchObject({ covered: 3, unused: 2 });
  });

  it("stops being required when it is off, changed or removed, or the domain lapses, and stays that way", async () => {
    const must = () => mustUseCompanySignIn(db, `pat@${domainA}`);
    const required = async () => {
      await on();
      expect(await requireCompanySignIn(db, ana, true)).toBe("ok");
      expect(await must()).toBe(true);
      expect(await getCompanySignIn(db, ana.orgId)).toMatchObject({ required: true });
    };
    await required();
    await switchCompanySignIn(db, ana, false);
    expect(await must()).toBe(false);
    await switchCompanySignIn(db, ana, true);
    expect(await must()).toBe(false);
    await required();
    await saveCompanySignIn(db, ana, { ...settings, clientSecret: "secret-2" });
    expect(await must()).toBe(false);
    expect(await getCompanySignIn(db, ana.orgId)).toMatchObject({ enabled: false, required: false });
    await required();
    await db.update(organizationDomain).set({ verifiedAt: null }).where(eq(organizationDomain.domain, domainA));
    expect(await must()).toBe(false);
    expect(await requireCompanySignIn(db, ana, true)).toBe("no-domain");
    await db.update(organizationDomain).set({ verifiedAt: new Date() }).where(eq(organizationDomain.domain, domainA));
    expect(await requireCompanySignIn(db, ana, false)).toBe("ok");
    expect(await must()).toBe(false);
    await required();
    await removeCompanySignIn(db, ana);
    expect(await must()).toBe(false);
  });

  it("isn't required again by proving a domain after the last one went, and says when a new one widens it", async () => {
    await on();
    expect(await requireCompanySignIn(db, ana, true)).toBe("ok");
    const prove = async (name: string) => {
      await addDomain(db, ana, name);
      const d = (await listDomains(db, ana.orgId)).find((x) => x.domain === name)!;
      return { id: d.id, result: await verifyDomain(db, ana, d.id, async () => ({ state: "found", values: [d.recordValue] })) };
    };
    const second = await prove(`second-${domainA}`);
    expect(second.result).toMatchObject({ ok: true, required: true });
    // One of two goes: still required for the other.
    await removeDomain(db, ana, second.id);
    expect(await getCompanySignIn(db, ana.orgId)).toMatchObject({ required: true });
    // The last one lapses.
    const now = new Date();
    await db.update(organizationDomain).set({ checkedAt: null, missingSince: new Date(now.getTime() - 8 * 86_400_000) }).where(eq(organizationDomain.domain, domainA));
    expect(await recheckDomains(db, { now, orgIds: [ana.orgId], resolve: async () => ({ state: "none" }) })).toMatchObject({ lapsed: 1 });
    expect(await getCompanySignIn(db, ana.orgId)).toMatchObject({ enabled: true, required: false });
    expect((await prove(`third-${domainA}`)).result).toMatchObject({ ok: true, required: false });
  });

  it("removing it deletes the secret and links, and leaves accounts alone", async () => {
    const service = await on();
    await settleCompanySignIn(db, service, claims());
    expect(await removeCompanySignIn(db, ana)).toBe(true);
    expect(await getCompanySignIn(db, ana.orgId)).toBeNull();
    expect(await db.$count(companyIdentity, eq(companyIdentity.orgId, ana.orgId))).toBe(0);
    expect(await db.$count(user, eq(user.organizationId, ana.orgId))).toBe(2);
    expect(await settleCompanySignIn(db, service, claims())).toEqual({ ok: false, reason: "changed" });
  });
});
