/**
 * The 360 report: the person's link, sharing with the manager (checked on
 * every read, stops on turning off or a team move), and goals that carry only
 * all raters' average and the target. Database tests skip without
 * DATABASE_URL (always run in CI).
 */
import { asc, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, devGoal, devPlan, item, managerTeam, organization, person, response, team, user } from "@/db/schema";
import { goalFromRow } from "@/lib/feedback/report";
import { changeAssessmentStatus } from "./assessments";
import { issueSubjectLink, list360Templates, start360 } from "./feedback";
import { score } from "@/lib/scoring/score";
import {
  addGoalFrom360,
  addGoalFromSubjectLink,
  forManager,
  getSharedReport,
  getSubjectReport,
  listSharedReports,
  setReportSharing,
} from "./feedback-report";
import { setPseudonymous } from "./pseudonyms";
import { createOrganizationForUser } from "./organizations";
import { addPerson, removePerson } from "./people";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("goalFromRow", () => {
  const row = { competencyId: "c", name: "Listening", self: 5, all: 2.6, target: 4, gap: 1.4, groups: [] };
  it("carries only all raters' average and the target", () => {
    expect(goalFromRow(row)).toEqual({ competency: "Listening", currentLevel: 3, targetLevel: 4, why: "From 360 feedback." });
    expect(goalFromRow({ ...row, target: null, all: 4.8 })).toMatchObject({ currentLevel: 5, targetLevel: 5 });
    expect(goalFromRow({ ...row, all: null })).toBeNull();
  });
});

describe("forManager", () => {
  const comps = [{ id: "c1", name: "Listening", targetLevel: 4 }, { id: "c2", name: "Trust", targetLevel: 4 }];
  const items = [
    { id: "i1", competencyId: "c1", type: "rating" as const },
    { id: "i2", competencyId: "c2", type: "rating" as const },
  ];
  const raters = (n: number, only?: string) =>
    Array.from({ length: n }, () => ({
      groupTag: null,
      answers: items.map((i) => ({ itemId: i.id, rating: only && i.id !== only ? null : 4, dontKnow: Boolean(only && i.id !== only), comment: null })),
    }));
  it("drops group columns and any competency a rater could take their own answers out of", () => {
    const all = score(comps, items, [...raters(5), ...raters(1, "i1")], 5);
    const themes = [{ itemId: "q", question: "Keep doing?", themes: [{ name: "Communication", count: 5, keywords: [] }] }];
    const shown = forManager({ state: "ready", name: "x", responses: 6, all, groups: [{ key: "peer", label: "Peers", scores: all }], self: null, themes, items: [] });
    if (shown.state !== "ready") throw new Error();
    expect(shown.groups).toEqual([]);
    expect(shown.themes).toEqual([]);
    expect(shown.all.competencies.map((c) => [c.name, c.mean])).toEqual([
      ["Listening", 4],
      ["Trust", null],
    ]);
  });
});

describe.skipIf(!hasDb)("360 report (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@report360.test`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  /** A closed 360 for Kim (on a team with a manager) with 5 peer and 5 other responses. */
  async function closed360(name: string, each = 5) {
    const owner = crypto.randomUUID();
    await db.insert(user).values({ id: owner, name: "", email: mail(name) });
    userIds.push(owner);
    const orgId = await createOrganizationForUser(db, owner, `Org ${name}`);
    orgIds.push(orgId);
    const [t] = await db.insert(team).values({ orgId, name: "Ops" }).returning();
    const [t2] = await db.insert(team).values({ orgId, name: "Sales" }).returning();
    const manager = crypto.randomUUID();
    await db.insert(user).values({ id: manager, name: "M", email: mail(`m-${name}`), organizationId: orgId, organizationRole: "manager" });
    userIds.push(manager);
    await db.insert(managerTeam).values({ userId: manager, teamId: t.id });
    const kim = await addPerson(db, orgId, { name: "Kim Lee", email: mail(`kim-${name}`), jobTitle: null, teamId: t.id });
    if (!kim.ok) throw new Error();
    const set = (await list360Templates(db, orgId)).find((x) => x.name === "Leadership 360")!;
    const started = await start360(db, orgId, { personId: kim.id, templateId: set.id });
    if (!started.ok) throw new Error();
    const id = started.id;
    const link = await issueSubjectLink(db, orgId, id);
    if (!link.ok) throw new Error();
    await changeAssessmentStatus(db, orgId, id, "open");
    const ratings = (await db.select({ id: item.id, type: item.type }).from(item).where(eq(item.assessmentId, id)).orderBy(asc(item.position))).filter(
      (i) => i.type === "rating",
    );
    for (const [group, rating] of [["peer", 4], ["other", 2]] as const) {
      for (let k = 0; k < (group === "peer" ? each : each === 5 ? 5 : 0); k++) {
        const [r] = await db.insert(response).values({ assessmentId: id, groupTag: group, submittedOn: "2026-12-17" }).returning();
        await db.insert(answer).values(ratings.map((i) => ({ responseId: r.id, itemId: i.id, rating })));
      }
    }
    await changeAssessmentStatus(db, orgId, id, "close");
    return { owner, orgId, id, token: link.token, manager, kimId: kim.id, otherTeam: t2.id };
  }

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  it("gives the person their report on their link, and nothing once they are removed", async () => {
    const a = await closed360("link");
    const got = await getSubjectReport(db, a.token);
    if (got.state !== "ok" || got.results.state !== "ready") throw new Error();
    expect(got.shared).toBe(false);
    expect(got.firstName).toBe("Kim");
    expect(got.report?.rows.length).toBeGreaterThan(0);
    expect(got.report?.rows[0].all).toBe(3);
    expect(await getSubjectReport(db, "z".repeat(43))).toEqual({ state: "invalid" });
    await removePerson(db, a.orgId, a.kimId);
    expect(await getSubjectReport(db, a.token)).toEqual({ state: "invalid" });
  });

  it("shows the report to the manager only while shared and while the person stays on that team", async () => {
    const a = await closed360("share");
    expect(await listSharedReports(db, a.orgId, a.manager)).toEqual([]);
    expect(await getSharedReport(db, a.orgId, a.manager, a.id)).toBeNull();

    expect(await setReportSharing(db, a.token, true)).toBe("ok");
    expect((await listSharedReports(db, a.orgId, a.manager)).map((r) => r.id)).toEqual([a.id]);
    const seen = await getSharedReport(db, a.orgId, a.manager, a.id);
    expect(seen).toMatchObject({ person: "Kim Lee", results: { state: "ready" } });
    // Another organization's manager id sees nothing.
    const b = await closed360("share-other");
    expect(await getSharedReport(db, b.orgId, a.manager, a.id)).toBeNull();

    // A team move stops it on the next request.
    await db.update(person).set({ teamId: a.otherTeam }).where(eq(person.id, a.kimId));
    expect(await getSharedReport(db, a.orgId, a.manager, a.id)).toBeNull();
    await db.update(person).set({ teamId: null }).where(eq(person.id, a.kimId));
    expect(await getSharedReport(db, a.orgId, a.manager, a.id)).toBeNull();

    // Sharing again from the old team, then turning it off.
    const [{ id: ops }] = await db.select({ id: team.id }).from(team).where(eq(team.orgId, a.orgId)).orderBy(asc(team.name)).limit(1);
    await db.update(person).set({ teamId: ops }).where(eq(person.id, a.kimId));
    expect(await setReportSharing(db, a.token, true)).toBe("ok");
    expect(await getSharedReport(db, a.orgId, a.manager, a.id)).not.toBeNull();
    expect(await setReportSharing(db, a.token, false)).toBe("ok");
    expect(await getSharedReport(db, a.orgId, a.manager, a.id)).toBeNull();
    expect(await setReportSharing(db, "z".repeat(43), true)).toBe("invalid");

    // A manager of another team sees nothing; in pseudonymous mode the manager sees the code.
    const other = crypto.randomUUID();
    await db.insert(user).values({ id: other, name: "O", email: mail("other-mgr"), organizationId: a.orgId, organizationRole: "manager" });
    userIds.push(other);
    await db.insert(managerTeam).values({ userId: other, teamId: a.otherTeam });
    expect(await setReportSharing(db, a.token, true)).toBe("ok");
    expect(await getSharedReport(db, a.orgId, other, a.id)).toBeNull();
    expect(await setPseudonymous(db, a.orgId, a.owner, true)).toBe("ok");
    const coded = await listSharedReports(db, a.orgId, a.manager);
    expect(coded).toHaveLength(1);
    expect(coded[0].person).not.toContain("Kim");
  });

  it("has no report below 5 raters, for the person, the manager or a goal", async () => {
    const a = await closed360("few", 4);
    const got = await getSubjectReport(db, a.token);
    expect(got).toMatchObject({ state: "ok", report: null, results: { state: "locked" } });
    await setReportSharing(db, a.token, true);
    expect(await getSharedReport(db, a.orgId, a.manager, a.id)).toMatchObject({ report: null, results: { state: "locked" } });
    const [c] = await db.select({ id: item.competencyId }).from(item).where(eq(item.assessmentId, a.id)).limit(1);
    expect(await addGoalFrom360(db, a.orgId, a.id, c.id!, { createPlan: true })).toEqual({ ok: false, reason: "not-ready" });
  });

  it("turns a gap into a goal with only the average and target; the person needs an open plan", async () => {
    const a = await closed360("goal");
    const got = await getSubjectReport(db, a.token);
    if (got.state !== "ok" || !got.report) throw new Error();
    const row = got.report.rows[0];
    expect(await addGoalFromSubjectLink(db, a.token, row.competencyId)).toEqual({ ok: false, reason: "no-plan" });
    expect(await db.select().from(devPlan).where(eq(devPlan.personId, a.kimId))).toEqual([]);

    // A practitioner can start the plan.
    expect(await addGoalFrom360(db, a.orgId, a.id, row.competencyId, { createPlan: true })).toEqual({ ok: true, added: true });
    expect(await addGoalFrom360(db, a.orgId, a.id, row.competencyId, { createPlan: true })).toEqual({ ok: true, added: false });
    const goals = await db
      .select({ competency: devGoal.competency, currentLevel: devGoal.currentLevel, targetLevel: devGoal.targetLevel, why: devGoal.why })
      .from(devGoal)
      .innerJoin(devPlan, eq(devPlan.id, devGoal.planId))
      .where(eq(devPlan.personId, a.kimId));
    expect(goals).toEqual([goalFromRow(row)]);
    expect(JSON.stringify(goals)).not.toMatch(/peer|other|rater group/i);

    // Now the person can add another from their link.
    const second = got.report.rows[1];
    expect(await addGoalFromSubjectLink(db, a.token, second.competencyId)).toEqual({ ok: true, added: true });
    // Another organization can't.
    const b = await closed360("goal-other");
    expect(await addGoalFrom360(db, b.orgId, a.id, row.competencyId, { createPlan: true })).toEqual({ ok: false, reason: "not-found" });
  });
});
