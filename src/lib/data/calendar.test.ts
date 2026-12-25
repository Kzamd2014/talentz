/**
 * What a practitioner's or manager's calendar entry says, and who can get
 * one, against a real Postgres (skipped without DATABASE_URL; runs in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { assessment, change, devPlan, managerTeam, organization, person, team, user } from "@/db/schema";
import { managerEntry, practitionerEntry } from "./calendar";
import { createPlan } from "./dev-plans";
import { list360Templates, start360 } from "./feedback";
import { addPerson } from "./people";
import { closeReview, createReview } from "./talent-reviews";

const hasDb = Boolean(process.env.DATABASE_URL);
const TZ = "America/Chicago";

describe.skipIf(!hasDb)("calendar entries (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  let org = "";
  let otherOrg = "";
  let teamId = "";
  let otherTeam = "";
  let personId = "";
  let code = "";
  let planId = "";
  let surveyId = "";
  let changeId = "";
  let reviewId = "";
  const managers: string[] = [];

  async function newManager(orgId: string, teams: string[]) {
    const id = crypto.randomUUID();
    await db.insert(user).values({ id, name: "Mgr", email: `m-${id.slice(0, 8)}-${run}@cal.test`, organizationId: orgId, organizationRole: "manager" });
    managers.push(id);
    for (const t of teams) await db.insert(managerTeam).values({ userId: id, teamId: t });
    return id;
  }

  beforeAll(async () => {
    [{ id: org }] = await db.insert(organization).values({ name: "Calendar A" }).returning();
    [{ id: otherOrg }] = await db.insert(organization).values({ name: "Calendar B" }).returning();
    [{ id: teamId }] = await db.insert(team).values({ orgId: org, name: "Wards" }).returning();
    [{ id: otherTeam }] = await db.insert(team).values({ orgId: org, name: "Clinic" }).returning();
    const added = await addPerson(db, org, { name: "Kim Lee", email: `kim-${run}@cal.test`, jobTitle: "", teamId });
    if (!added.ok) throw new Error("person");
    personId = added.id;
    [{ code }] = await db.select({ code: person.code }).from(person).where(eq(person.id, personId));
    planId = (await createPlan(db, org, personId, { title: "Kim Lee: grow as a lead", reviewOn: null }))!;
    await db.update(devPlan).set({ checkInRhythm: "monthly", nextCheckInOn: "2027-02-01" }).where(eq(devPlan.id, planId));
    // Closes at the end of Dec 31 in Chicago, which is already Jan 1 in UTC.
    [{ id: surveyId }] = await db
      .insert(assessment)
      .values({ orgId: org, name: "Winter pulse", status: "open", closeAt: new Date("2027-01-01T05:59:59Z") })
      .returning();
    [{ id: changeId }] = await db.insert(change).values({ orgId: org, name: "New rota", startDate: "2027-01-10", goLiveDate: "2027-03-01" }).returning();
    const review = await createReview(db, org, { name: "Spring review", reviewOn: "2027-04-02", teamIds: [teamId], fromReviewId: null });
    if (!review.ok) throw new Error("review");
    reviewId = review.id;
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [org, otherOrg].filter(Boolean)));
    if (managers.length) await db.delete(user).where(inArray(user.id, managers));
    await client.end();
  });

  it("gives a practitioner each kind of date, on the right day", async () => {
    expect(await practitionerEntry(db, org, "survey", surveyId, TZ)).toMatchObject({ on: "2026-12-31", title: "Survey closes at 23:59: Winter pulse" });
    expect(await practitionerEntry(db, org, "survey", surveyId, "Not/AZone")).toMatchObject({ on: "2027-01-01", title: "Survey closes at 05:59 UTC: Winter pulse" });
    expect(await practitionerEntry(db, org, "check-in", planId, TZ)).toMatchObject({ on: "2027-02-01", title: "Development plan check-in: Kim Lee" });
    expect(await practitionerEntry(db, org, "review", reviewId, TZ)).toMatchObject({ on: "2027-04-02", title: "Talent review: Spring review" });
    expect(await practitionerEntry(db, org, "go-live", changeId, TZ)).toMatchObject({ on: "2027-03-01", title: "Go-live: New rota" });
  });

  it("gives another organization nothing", async () => {
    for (const [kind, id] of [["survey", surveyId], ["check-in", planId], ["review", reviewId], ["go-live", changeId]] as const) {
      expect(await practitionerEntry(db, otherOrg, kind, id, TZ), kind).toBeNull();
    }
  });

  it("says nothing about who a 360 is about, not even their code or a name typed as its title", async () => {
    const [template] = await list360Templates(db, org);
    const started = await start360(db, org, { personId, templateId: template.id });
    if (!started.ok) throw new Error("360");
    await db.update(assessment).set({ name: `Kim Lee 360 ${code}`, status: "open", closeAt: new Date("2027-01-01T05:59:59Z") }).where(eq(assessment.id, started.id));
    const entry = (await practitionerEntry(db, org, "survey", started.id, TZ))!;
    expect(entry.title).toBe("360 feedback closes at 23:59");
    expect(`${entry.title} ${entry.description}`).not.toMatch(new RegExp(`Kim|Lee|${code}`));
  });

  it("shows the code, never the name, in pseudonymous mode, to practitioners and managers", async () => {
    const manager = await newManager(org, [teamId]);
    await db.update(devPlan).set({ sharedWithManager: true, sharedTeamId: teamId }).where(eq(devPlan.id, planId));
    expect(await managerEntry(db, org, manager, "check-in", planId)).toMatchObject({ title: "Development plan check-in: Kim Lee" });
    // Shared with this team's manager only.
    expect(await managerEntry(db, org, await newManager(org, [otherTeam]), "check-in", planId)).toBeNull();
    await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, org));
    try {
      for (const entry of [await practitionerEntry(db, org, "check-in", planId, TZ), await managerEntry(db, org, manager, "check-in", planId)]) {
        expect(entry?.title).toBe(`Development plan check-in: ${code}`);
        expect(JSON.stringify(entry)).not.toMatch(/Kim|Lee|cal\.test/);
      }
    } finally {
      await db.update(organization).set({ pseudonymous: false }).where(eq(organization.id, org));
      await db.update(devPlan).set({ sharedWithManager: false, sharedTeamId: null }).where(eq(devPlan.id, planId));
    }
  });

  it("gives a manager only what they can already open", async () => {
    const mine = await newManager(org, [teamId]);
    const elsewhere = await newManager(org, [otherTeam]);
    expect(await managerEntry(db, org, mine, "review", reviewId)).toMatchObject({ on: "2027-04-02", title: "Talent review: Spring review" });
    expect(await managerEntry(db, org, elsewhere, "review", reviewId)).toBeNull();
    // Not shared, no finished readiness round for their team, and surveys are never for managers.
    expect(await managerEntry(db, org, mine, "check-in", planId)).toBeNull();
    expect(await managerEntry(db, org, mine, "go-live", changeId)).toBeNull();
    expect(await managerEntry(db, org, mine, "survey", surveyId)).toBeNull();
  });

  it("has nothing for a date that isn't set or no longer matters", async () => {
    await db.update(devPlan).set({ checkInRhythm: "none" }).where(eq(devPlan.id, planId));
    await db.update(change).set({ goLiveDate: null }).where(eq(change.id, changeId));
    await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, surveyId));
    await closeReview(db, org, reviewId);
    for (const [kind, id] of [["survey", surveyId], ["check-in", planId], ["review", reviewId], ["go-live", changeId]] as const) {
      expect(await practitionerEntry(db, org, kind, id, TZ), kind).toBeNull();
    }
  });
});
