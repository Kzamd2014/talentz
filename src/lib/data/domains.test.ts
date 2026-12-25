/**
 * Proving email domains, against a real Postgres (skipped without
 * DATABASE_URL; runs in CI). DNS answers are made up; nothing here calls out.
 */
import { eq, inArray, like } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { activity, organization, organizationDomain, user } from "@/db/schema";
import type { TxtLookup } from "@/lib/sso/dns";
import { addDomain, listDomains, MAX_DOMAINS, recheckDomains, removeDomain, verifyDomain } from "./domains";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("organization domains (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const name = `acme-${run}.example`;
  let ana = { userId: "", orgId: "" };
  let bo = { userId: "", orgId: "" };
  let pat = { userId: "", orgId: "" };

  async function person(orgId: string, label: string, role: "owner" | "practitioner") {
    const id = crypto.randomUUID();
    await db.insert(user).values({ id, name: label, email: `${label}-${run}@domains.test`, organizationId: orgId, organizationRole: role });
    return { userId: id, orgId };
  }

  beforeAll(async () => {
    const orgs = await db.insert(organization).values([{ name: "Domains A" }, { name: "Domains B" }]).returning();
    ana = await person(orgs[0].id, "ana", "owner");
    pat = await person(orgs[0].id, "pat", "practitioner");
    bo = await person(orgs[1].id, "bo", "owner");
  });
  afterEach(async () => {
    await db.delete(organizationDomain).where(inArray(organizationDomain.orgId, [ana.orgId, bo.orgId]));
  });
  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [ana.orgId, bo.orgId].filter(Boolean)));
    await db.delete(user).where(like(user.email, `%-${run}@domains.test`));
    await client.end();
  });

  async function add(who: typeof ana, domain = name) {
    expect(await addDomain(db, who, domain)).toEqual({ ok: true, domain });
    return (await listDomains(db, who.orgId)).find((d) => d.domain === domain)!;
  }
  const says = (answer: TxtLookup) => vi.fn(async () => answer);
  const found = (...values: string[]) => says({ state: "found", values });

  it("counts a domain only once its own record is there", async () => {
    const d = await add(ana);
    expect(d).toMatchObject({ verifiedAt: null, recordName: `_talentz-challenge.${name}` });
    expect(await verifyDomain(db, ana, d.id, says({ state: "none" }))).toEqual({ ok: false, reason: "no-record" });
    expect(await verifyDomain(db, ana, d.id, says({ state: "failed" }))).toEqual({ ok: false, reason: "lookup-failed" });
    expect(await verifyDomain(db, ana, d.id, found("talentz-verify=other", `x${d.recordValue}`))).toEqual({ ok: false, reason: "wrong-record" });
    expect((await listDomains(db, ana.orgId))[0].verifiedAt).toBeNull();
    const dns = found("v=spf1 -all", d.recordValue);
    expect(await verifyDomain(db, ana, d.id, dns)).toEqual({ ok: true, domain: name, already: false, required: false });
    expect(dns).toHaveBeenCalledWith(d.recordName);
    expect((await listDomains(db, ana.orgId))[0].verifiedAt).toBeInstanceOf(Date);
    expect(await verifyDomain(db, ana, d.id, says({ state: "none" }))).toEqual({ ok: true, domain: name, already: true, required: false });
  });

  it("gives each organization its own record, and one organization's record proves nothing for another", async () => {
    const a = await add(ana);
    const b = await add(bo);
    expect(a.recordValue).not.toBe(b.recordValue);
    expect(await verifyDomain(db, bo, b.id, found(a.recordValue))).toEqual({ ok: false, reason: "wrong-record" });
    // Nor can one organization work on the other's entry.
    expect(await verifyDomain(db, bo, a.id, found(a.recordValue))).toEqual({ ok: false, reason: "not-found" });
    expect(await removeDomain(db, bo, a.id)).toBeNull();
    expect(await listDomains(db, ana.orgId)).toHaveLength(1);
  });

  it("lets only one organization hold a proved domain, even when both prove it at once", async () => {
    const a = await add(ana);
    const b = await add(bo);
    const both = found(a.recordValue, b.recordValue);
    const results = await Promise.all([verifyDomain(db, ana, a.id, both), verifyDomain(db, bo, b.id, both)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.reason === "taken")).toHaveLength(1);
    // Removing it frees it for the other.
    const [winner, loser] = results[0].ok ? [[ana, a], [bo, b]] as const : [[bo, b], [ana, a]] as const;
    expect(await removeDomain(db, winner[0], winner[1].id)).toBe(name);
    expect(await verifyDomain(db, loser[0], loser[1].id, both)).toMatchObject({ ok: true });
  });

  it("stops counting a domain only after its record has been gone for a week", async () => {
    const d = await add(ana);
    await verifyDomain(db, ana, d.id, found(d.recordValue));
    const start = Date.now();
    const day = (n: number) => new Date(start + n * 86_400_000);
    const recheck = (n: number, resolve: ReturnType<typeof says>) => recheckDomains(db, { now: day(n), resolve, orgIds: [ana.orgId] });
    const now = async () => (await listDomains(db, ana.orgId))[0];
    const gone = says({ state: "none" });

    // Not due yet: it was looked at just now.
    expect(await recheck(0, gone)).toEqual({ checked: 0, missing: 0, lapsed: 0 });
    expect(await recheck(1, gone)).toEqual({ checked: 1, missing: 1, lapsed: 0 });
    expect(await now()).toMatchObject({ verifiedAt: expect.any(Date), missingSince: day(1) });
    // Put back in time: the count starts again.
    await recheck(2, found(d.recordValue));
    expect((await now()).missingSince).toBeNull();
    // No answer is never "gone".
    for (const n of [3, 12, 20]) expect(await recheck(n, says({ state: "failed" }))).toEqual({ checked: 0, missing: 0, lapsed: 0 });
    expect((await now()).missingSince).toBeNull();
    // Another owner's record under the same name counts as gone too.
    await recheck(21, found("talentz-verify=someone-else"));
    expect(await recheck(27, gone)).toMatchObject({ missing: 1, lapsed: 0 });
    expect(await recheck(28.5, gone)).toMatchObject({ missing: 1, lapsed: 1 });
    expect(await now()).toMatchObject({ verifiedAt: null, missingSince: null });
    const [note] = await db.select().from(activity).where(eq(activity.organizationId, ana.orgId));
    expect(note).toMatchObject({ action: "domain_lapsed", actorEmail: "Talentz", subject: name });
    // The new owner of the domain can now prove it.
    const b = await add(bo);
    expect(await verifyDomain(db, bo, b.id, found(b.recordValue))).toMatchObject({ ok: true });
  });

  it("is for owners only, checked again when the change is made", async () => {
    expect(await addDomain(db, pat, name)).toEqual({ ok: false, reason: "not-owner" });
    const d = await add(ana);
    expect(await verifyDomain(db, pat, d.id, found(d.recordValue))).toEqual({ ok: false, reason: "not-owner" });
    expect(await removeDomain(db, pat, d.id)).toBeNull();
    // An owner of another organization, sending this organization's id.
    expect(await addDomain(db, { userId: bo.userId, orgId: ana.orgId }, `x-${name}`)).toEqual({ ok: false, reason: "not-owner" });
  });

  it("refuses repeats, odd names and too many", async () => {
    await add(ana);
    expect(await addDomain(db, ana, name.toUpperCase())).toEqual({ ok: false, reason: "already-listed" });
    expect(await addDomain(db, ana, "localhost")).toEqual({ ok: false, reason: "invalid" });
    for (let i = 1; i < MAX_DOMAINS; i++) await add(ana, `n${i}-${name}`);
    expect(await addDomain(db, ana, `more-${name}`)).toEqual({ ok: false, reason: "too-many" });
  });
});
