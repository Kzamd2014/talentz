/**
 * Pseudonymous mode. The pure helpers always run; the database checks run
 * against a real Postgres (skipped without DATABASE_URL; always in CI). With
 * the mode on, no reader that feeds a dashboard page, a change report or a
 * practitioner email may return a person's or stakeholder's name or email.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { activity, devPlan, organization, person, user } from "@/db/schema";
import type { Email } from "@/lib/email";
import { getChangePlan, saveChangePlan } from "./change-plan";
import { getChangeReport, setReportShowsMap } from "./change-report";
import { createChange } from "./changes";
import { runCheckInReminders } from "./check-in-reminders";
import { createPlan, getPlan, listPlans } from "./dev-plans";
import { createOrganizationForUser } from "./organizations";
import { addPerson, exportPerson, getPerson, listPeople, pastePeople, recordPersonExport, updatePerson } from "./people";
import { isPseudonymous, newCodes, revealName, setPseudonymous, swapNames } from "./pseudonyms";
import { createStakeholder, getStakeholder, listStakeholders, updateStakeholder } from "./stakeholders";

describe("swapNames", () => {
  it("swaps whole names, longest first, ignoring case", () => {
    const pairs = [
      { name: "Sam", code: "S-1001" },
      { name: "Sam Lee", code: "S-1002" },
    ];
    expect(swapNames("Win support from sam lee, then Sam. Samples stay.", pairs)).toBe("Win support from S-1002, then S-1001. Samples stay.");
  });

  it("leaves text alone when a name is one letter or has regex characters", () => {
    expect(swapNames("A plan (draft)", [{ name: "A", code: "S-1" }])).toBe("A plan (draft)");
    expect(swapNames("Ask Jo (HR) today", [{ name: "Jo (HR)", code: "S-2" }])).toBe("Ask S-2 today");
  });
});

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("pseudonymous mode (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@pseudo.test`;
  let orgId = "";
  let owner = "";
  let practitionerId = "";
  const users: string[] = [];

  beforeAll(async () => {
    owner = crypto.randomUUID();
    practitionerId = crypto.randomUUID();
    await db.insert(user).values([
      { id: owner, name: "", email: mail("owner") },
      { id: practitionerId, name: "", email: mail("prac") },
    ]);
    users.push(owner, practitionerId);
    orgId = await createOrganizationForUser(db, owner, "Pseudo org");
    await db.update(user).set({ organizationId: orgId, organizationRole: "practitioner" }).where(inArray(user.id, [practitionerId]));
  });

  afterAll(async () => {
    if (!hasDb) return;
    if (orgId) await db.delete(organization).where(inArray(organization.id, [orgId]));
    await db.delete(user).where(inArray(user.id, users));
    await client.end();
  });

  it("gives every person and stakeholder a code unique in the organization", async () => {
    const codes = await newCodes(db, orgId, "person", 50);
    expect(new Set(codes).size).toBe(50);
    for (const c of codes) expect(c).toMatch(/^P-\d{4}$/);
    expect((await newCodes(db, orgId, "stakeholder", 1))[0]).toMatch(/^S-\d{4}$/);

    const added = await addPerson(db, orgId, { name: "Kim Lee", email: mail("kim"), jobTitle: null, teamId: null });
    if (!added.ok) throw new Error(added.reason);
    await pastePeople(db, orgId, [
      { name: "Kim Lee", email: mail("kim"), teamName: null, jobTitle: "Lead", line: 1 },
      { name: "Pat Ng", email: mail("pat"), teamName: null, jobTitle: null, line: 2 },
    ]);
    const people = await listPeople(db, orgId);
    expect(people.find((p) => p.id === added.id)?.code).toBe(added.code); // a pasted update keeps the code
    expect(new Set(people.map((p) => p.code)).size).toBe(people.length);
  });

  it("only an owner turns the mode on or reveals a name", async () => {
    expect(await setPseudonymous(db, orgId, practitionerId, true)).toBe("not-owner");
    expect(await isPseudonymous(db, orgId)).toBe(false);
    expect(await setPseudonymous(db, orgId, owner, true)).toBe("ok");
    expect(await isPseudonymous(db, orgId)).toBe(true);

    const [kim] = (await listPeople(db, orgId)).filter((p) => p.code && p.name === p.code).slice(0, 1);
    expect(await revealName(db, orgId, { userId: practitionerId, email: mail("prac") }, "person", kim.id)).toEqual({ ok: false, reason: "not-owner" });
    const revealed = await revealName(db, orgId, { userId: owner, email: mail("owner") }, "person", kim.id);
    expect(revealed.ok && revealed.code).toBe(kim.code);
    expect(revealed.ok && revealed.email).toMatch(/@pseudo\.test$/);
    // Recorded by code, never by name.
    const log = await db.select().from(activity).where(eq(activity.organizationId, orgId));
    expect(log.filter((a) => a.action === "name_revealed").map((a) => a.subject)).toEqual([kim.code]);
    expect(JSON.stringify(log)).not.toContain("Kim");
    // Downloading their data is recorded the same way.
    await recordPersonExport(db, { orgId, userId: owner, email: mail("owner") }, kim.id);
    const after = await db.select().from(activity).where(eq(activity.organizationId, orgId));
    expect(after.filter((a) => a.action === "person_exported").map((a) => a.subject)).toEqual([kim.code]);
    // Another organization's owner can't reveal anyone here.
    const otherOwner = crypto.randomUUID();
    await db.insert(user).values({ id: otherOwner, name: "", email: mail("other") });
    users.push(otherOwner);
    const otherOrg = await createOrganizationForUser(db, otherOwner, "Other pseudo org");
    try {
      expect(await revealName(db, otherOrg, { userId: otherOwner, email: mail("other") }, "person", kim.id)).toEqual({ ok: false, reason: "not-found" });
      // An owner of another organization is not an owner here.
      expect(await revealName(db, orgId, { userId: otherOwner, email: mail("other") }, "person", kim.id)).toEqual({ ok: false, reason: "not-owner" });
    } finally {
      await db.delete(organization).where(inArray(organization.id, [otherOrg]));
    }
  });

  it("keeps names and emails out of every reader while the mode is on", async () => {
    await setPseudonymous(db, orgId, owner, true);
    const kim = (await listPeople(db, orgId)).find((p) => p.jobTitle === "Lead")!;
    const planId = (await createPlan(db, orgId, kim.id, { title: "Growth plan", reviewOn: null }))!;
    const changeId = await createChange(db, orgId, { name: "New CRM", description: null, startDate: "2027-01-10", goLiveDate: null });
    const sid = (await createStakeholder(db, orgId, changeId, {
      name: "Morgan Hale",
      group: "Finance",
      notes: null,
      influence: 5,
      support: 1,
      action: null,
      actionOwner: null,
    }))!;
    // Written while names showed; shown with the code now.
    await setPseudonymous(db, orgId, owner, false);
    await saveChangePlan(db, orgId, changeId, { items: [{ stage: "prepare", title: "Win support from Morgan Hale", stakeholder: true }] });
    await setPseudonymous(db, orgId, owner, true);
    await setReportShowsMap(db, orgId, changeId, true);

    const seen = JSON.stringify([
      await listPeople(db, orgId),
      await getPerson(db, orgId, kim.id),
      await listPlans(db, orgId),
      await getPlan(db, orgId, planId),
      await listStakeholders(db, orgId, changeId),
      await getStakeholder(db, orgId, changeId, sid),
      await getChangePlan(db, orgId, changeId),
      await getChangeReport(db, orgId, changeId),
    ]);
    for (const secret of ["Kim", "Pat Ng", "Morgan", "Hale", "@pseudo.test"]) expect(seen).not.toContain(secret);
    expect(seen).toContain(kim.code);
    const stakeholder = (await getStakeholder(db, orgId, changeId, sid))!;
    expect(stakeholder.name).toBe(stakeholder.code);
    expect((await getChangePlan(db, orgId, changeId))!.plan.items[0].title).toBe(`Win support from ${stakeholder.code}`);
    // A name typed while the mode is on stays as typed: it must never come back as a code.
    const typed = "Meet Morgan Hale, then morgan hale's team";
    await saveChangePlan(db, orgId, changeId, { items: [{ stage: "prepare", title: typed, owner: "Morgan Hale" }], savedWithCodes: false });
    const plan = (await getChangePlan(db, orgId, changeId))!;
    expect(plan).toMatchObject({ pseudonymous: true, plan: { items: [{ title: typed, owner: "Morgan Hale" }] } });
    expect(JSON.stringify([plan, (await getChangeReport(db, orgId, changeId))?.plan])).not.toContain(stakeholder.code);
    // Sorted by code, so the order says nothing about names.
    const codes = (await listPeople(db, orgId)).map((p) => p.name);
    expect(codes).toEqual([...codes].sort());

    // The download for the person themselves still has their real details (the route lets only owners have it).
    expect((await exportPerson(db, orgId, kim.id))?.person.name).toBe("Kim Lee");

    // Off again: names show.
    await setPseudonymous(db, orgId, owner, false);
    expect((await getPerson(db, orgId, kim.id))?.name).toBe("Kim Lee");
    expect((await getStakeholder(db, orgId, changeId, sid))?.name).toBe("Morgan Hale");
  });

  it("a paste without updateKnown leaves people already on the list alone", async () => {
    const before = (await listPeople(db, orgId)).length;
    const kim = (await listPeople(db, orgId)).find((p) => p.jobTitle === "Lead")!;
    const summary = await pastePeople(
      db,
      orgId,
      [
        { name: "Probe", email: mail("kim"), teamName: null, jobTitle: "PROBE", line: 1 },
        { name: "Lee Park", email: mail("lee"), teamName: null, jobTitle: null, line: 2 },
      ],
      { updateKnown: false },
    );
    expect(summary).toEqual({ added: 1, updated: 0, teamsCreated: [], leftAlone: 1 });
    expect((await getPerson(db, orgId, kim.id))?.jobTitle).toBe("Lead");
    expect((await listPeople(db, orgId)).length).toBe(before + 1);
  });

  it("an edit with a blank name or email keeps them", async () => {
    await setPseudonymous(db, orgId, owner, true);
    const kim = (await listPeople(db, orgId)).find((p) => p.jobTitle === "Lead")!;
    expect(await updatePerson(db, orgId, kim.id, { name: null, email: null, jobTitle: "Senior lead", teamId: null })).toMatchObject({ ok: true });
    const changeId = await createChange(db, orgId, { name: "Rota", description: null, startDate: "2027-01-10", goLiveDate: null });
    const input = { group: null, notes: null, influence: 3, support: 3, action: null, actionOwner: null };
    const sid = (await createStakeholder(db, orgId, changeId, { name: "Avery Stone", ...input }))!;
    expect(await updateStakeholder(db, orgId, changeId, sid, { name: null, ...input, support: 4 })).toBe(true);
    await setPseudonymous(db, orgId, owner, false);
    expect(await getPerson(db, orgId, kim.id)).toMatchObject({ name: "Kim Lee", email: mail("kim"), jobTitle: "Senior lead" });
    expect(await getStakeholder(db, orgId, changeId, sid)).toMatchObject({ name: "Avery Stone", support: 4 });
  });

  it("reminder emails to practitioners use the code; the person's own email still greets them by name", async () => {
    await setPseudonymous(db, orgId, owner, true);
    const [p] = await db.insert(person).values({ orgId, code: (await newCodes(db, orgId, "person", 1))[0], name: "Robin Vale", email: mail("robin") }).returning();
    const planId = (await createPlan(db, orgId, p.id, { title: "Plan", reviewOn: null }))!;
    // A date far from other test files' plans, so this run only reminds about ours.
    await db.update(devPlan).set({ checkInRhythm: "monthly", nextCheckInOn: "2045-06-03", linkTokenHash: "x", linkKind: "copy" }).where(inArray(devPlan.id, [planId]));
    const sent: Email[] = [];
    await runCheckInReminders(db, { now: new Date("2045-06-01T08:00:00Z"), send: async (e) => void sent.push(e), demo: false });
    const ours = sent.filter((e) => e.to.endsWith("@pseudo.test"));
    const toPractitioners = ours.filter((e) => e.to !== mail("robin"));
    expect(toPractitioners.length).toBe(2);
    for (const e of toPractitioners) expect(`${e.subject} ${e.text} ${e.html}`).not.toMatch(/Robin|Vale/);
    expect(toPractitioners[0].subject).toContain(p.code);
    expect(ours.find((e) => e.to === mail("robin"))?.text).toContain("Robin");
  });
});
