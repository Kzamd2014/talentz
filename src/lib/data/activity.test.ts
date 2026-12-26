/**
 * The activity record against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createDb, type Db } from "@/db";
import { activity, answer, invite, item, organization, response, user } from "@/db/schema";
import { ACTIVITY_LIMIT, activityCsv, activityLog, clearOldSignIns, listActivity, logDay, recordActivity, recordActivityOnce, recordSignIn } from "./activity";
import { createAssessment, listTemplates } from "./builder";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("activity record (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const orgIds: string[] = [];
  const userIds: string[] = [];

  async function newOrg(name: string) {
    const [org] = await db.insert(organization).values({ name }).returning();
    const id = crypto.randomUUID();
    await db.insert(user).values({ id, name: "", email: `${id}@activity.test`, organizationId: org.id, organizationRole: "owner" });
    orgIds.push(org.id);
    userIds.push(id);
    return { orgId: org.id, userId: id, email: `${id}@activity.test` };
  }

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, orgIds));
    await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  it("lists who did what, newest first, for the organization only", async () => {
    const a = await newOrg("Activity A");
    const b = await newOrg("Activity B");
    const pulse = (await listTemplates(db, a.orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, a.orgId, pulse.id, "Spring pulse"))!;

    await recordActivity(db, a, "assessment_created", { assessmentId: id });
    await recordActivity(db, a, "assessment_closed", { assessmentId: id });
    await recordActivity(db, a, "colleague_invited", { colleagueEmail: "sam@org-a.test" });
    await recordActivity(db, a, "ai_settings_changed");
    // Another organization's assessment id never reveals its name.
    await recordActivity(db, b, "assessment_closed", { assessmentId: id });

    const list = await listActivity(db, a.orgId);
    expect(list.map((e) => [e.who, e.action, e.subject])).toEqual([
      [a.email, "ai_settings_changed", null],
      [a.email, "colleague_invited", "sam@org-a.test"],
      [a.email, "assessment_closed", "Spring pulse"],
      [a.email, "assessment_created", "Spring pulse"],
    ]);
    expect(await listActivity(db, b.orgId)).toEqual([expect.objectContaining({ action: "assessment_closed", subject: null })]);
  });

  it("records something done over several calls once, but never skips the first", async () => {
    const a = await newOrg("Activity once");
    await recordActivityOnce(db, a, "colleague_invited", { colleagueEmail: "sam@org-a.test" });
    await recordActivityOnce(db, a, "colleague_invited", { colleagueEmail: "sam@org-a.test" });
    await recordActivityOnce(db, a, "colleague_invited", { colleagueEmail: "kim@org-a.test" });
    expect((await listActivity(db, a.orgId)).map((e) => e.subject)).toEqual(["kim@org-a.test", "sam@org-a.test"]);
  });

  it("gives owners every page of a period, and only their organization's", async () => {
    const a = await newOrg("Activity log A");
    const b = await newOrg("Activity log B");
    const row = (org: typeof a, at: string, subject: string) => ({ organizationId: org.orgId, userId: org.userId, actorEmail: org.email, action: "colleague_invited" as const, subject, createdAt: new Date(at) });
    await db.insert(activity).values([
      row(a, "2026-11-30T23:59:59Z", "before"),
      row(a, "2026-12-01T00:00:00Z", "first"),
      row(a, "2026-12-02T23:59:59Z", '=HYPERLINK("x")'),
      row(a, "2026-12-03T00:00:00Z", "after"),
      row(b, "2026-12-02T00:00:00Z", "theirs"),
    ]);
    const days = { from: "2026-12-01", to: "2026-12-02" };
    const log = await activityLog(db, a.orgId, days);
    expect(log.entries.map((e) => e.subject)).toEqual(['=HYPERLINK("x")', "first"]);
    expect(log).toMatchObject({ total: 2, page: 1, pages: 1 });
    const csv = await activityCsv(db, a.orgId, days);
    expect(csv.split("\r\n")).toEqual([
      '\uFEFF"Time (UTC)","Who","What","About","Code"',
      `"2026-12-02T23:59:59.000Z","${a.email}","invited","'=HYPERLINK(""x"")","colleague_invited"`,
      `"2026-12-01T00:00:00.000Z","${a.email}","invited","first","colleague_invited"`,
      "",
    ]);
    await db.insert(activity).values(Array.from({ length: ACTIVITY_LIMIT }, (_, i) => row(a, "2026-12-10T00:00:00Z", String(i))));
    const all = { from: null, to: null };
    expect(await activityLog(db, a.orgId, all, 2)).toMatchObject({ total: ACTIVITY_LIMIT + 4, page: 2, pages: 2, entries: { length: 4 } });
    for (const page of [99, 2.5]) expect((await activityLog(db, a.orgId, all, page)).page).toBe(2);
    for (const page of [Number.NaN, -1, 0]) expect((await activityLog(db, a.orgId, all, page)).page).toBe(1);
  });

  it("notes how owners and practitioners sign in, for the full log only, and forgets it after a year", async () => {
    const a = await newOrg("Activity sign-ins");
    await recordSignIn(db, { userId: a.userId }, "/magic-link/verify");
    await recordSignIn(db, { userId: a.userId }, "/callback/:id");
    await recordSignIn(db, { userId: a.userId, companyOrgId: a.orgId }, undefined);
    await recordSignIn(db, { userId: a.userId }, "/something-new");
    await recordSignIn(db, { userId: "nobody" }, "/magic-link/verify");
    // A manager may answer surveys, so when they were here is left out.
    await db.update(user).set({ organizationRole: "manager" }).where(eq(user.id, a.userId));
    await recordSignIn(db, { userId: a.userId }, "/magic-link/verify");
    const all = { from: null, to: null };
    const log = async () => (await activityLog(db, a.orgId, all)).entries.map((e) => [e.action, e.subject]);
    expect((await log()).sort()).toEqual([["signed_in", "Google or Microsoft"], ["signed_in", "an email link"], ["signed_in", "company sign-in"]]);
    expect(await listActivity(db, a.orgId)).toEqual([]);

    await recordActivity(db, a, "ai_settings_changed");
    const old = new Date("2020-01-01T00:00:00Z");
    await db.update(activity).set({ createdAt: old }).where(eq(activity.organizationId, a.orgId));
    await recordActivity(db, a, "signed_in", { text: "an email link" });
    await clearOldSignIns(db);
    expect((await log()).sort()).toEqual([["ai_settings_changed", null], ["signed_in", "an email link"]]);
  });

  it("takes only real days", () => {
    expect(logDay("2026-12-25")).toBe("2026-12-25");
    for (const raw of [undefined, "", "2026-02-31", "2026-1-1", "0026-01-01", ["2026-12-25"], "2026-12-25x"]) expect(logDay(raw)).toBeNull();
  });

  it("never mentions a respondent, a survey invite email or an answer", async () => {
    const a = await newOrg("Activity C");
    const pulse = (await listTemplates(db, a.orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, a.orgId, pulse.id, "Autumn pulse"))!;
    await db.insert(invite).values({ assessmentId: id, email: "priya.shah@respondent.test", groupTag: "Ops", tokenHash: crypto.randomUUID() });
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    const [r] = await db.insert(response).values({ assessmentId: id, groupTag: "Ops", submittedOn: "2026-12-12" }).returning();
    await db.insert(answer).values(
      items.map((i) => (i.type === "rating" ? { responseId: r.id, itemId: i.id, rating: 2 } : { responseId: r.id, itemId: i.id, comment: "Secret comment" })),
    );
    for (const action of ["assessment_created", "assessment_opened", "invitations_sent", "reminders_sent", "assessment_closed", "assessment_reopened", "assessment_rerun"] as const) {
      await recordActivity(db, a, action, { assessmentId: id });
    }
    const json = JSON.stringify(await listActivity(db, a.orgId));
    for (const leak of ["priya", "respondent.test", "Ops", "Secret", r.id]) expect(json).not.toContain(leak);
  });

  it("keeps the last 100, and a failure to record never stops the action", async () => {
    const a = await newOrg("Activity D");
    await db.insert(activity).values(
      Array.from({ length: ACTIVITY_LIMIT + 5 }, () => ({ organizationId: a.orgId, userId: a.userId, actorEmail: a.email, action: "ai_settings_changed" as const })),
    );
    expect(await listActivity(db, a.orgId)).toHaveLength(ACTIVITY_LIMIT);
    expect(await listActivity(db, a.orgId, 1000)).toHaveLength(ACTIVITY_LIMIT);

    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = { insert: () => ({ values: async () => Promise.reject(new Error("db down")) }) } as unknown as Db;
    await expect(recordActivity(broken, a, "ai_settings_changed")).resolves.toBeUndefined();
  });
});
