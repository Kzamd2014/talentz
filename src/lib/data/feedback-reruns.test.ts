/**
 * 360 reruns: a new round for the same person with raters carried over, and
 * change shown only for All raters, groups shown in both rounds and the
 * person's own view. Database tests skip without DATABASE_URL (always run in CI).
 */
import { asc, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, invite, item, organization, response, user } from "@/db/schema";
import { changeAssessmentStatus } from "./assessments";
import { addGoal, createPlan } from "./dev-plans";
import { addRaters, issueSubjectLink, list360Templates, saveSelfRating, start360 } from "./feedback";
import { getSubjectReport, planFor360 } from "./feedback-report";
import { get360Results } from "./feedback-results";
import { createOrganizationForUser } from "./organizations";
import { addPerson } from "./people";
import { createRerun, get360Comparison, getComparison } from "./reruns";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("360 reruns (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@reruns360.test`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  async function open360(name: string) {
    const owner = crypto.randomUUID();
    await db.insert(user).values({ id: owner, name: "", email: mail(name) });
    userIds.push(owner);
    const orgId = await createOrganizationForUser(db, owner, `Org ${name}`);
    orgIds.push(orgId);
    const kim = await addPerson(db, orgId, { name: "Kim Lee", email: mail(`kim-${name}`), jobTitle: null, teamId: null });
    if (!kim.ok) throw new Error(kim.reason);
    const set = (await list360Templates(db, orgId)).find((t) => t.name === "Leadership 360")!;
    const started = await start360(db, orgId, { personId: kim.id, templateId: set.id });
    if (!started.ok) throw new Error();
    expect(await changeAssessmentStatus(db, orgId, started.id, "open")).toBe("ok");
    return { orgId, personId: kim.id, id: started.id };
  }

  async function ratingItems(id: string) {
    return db.select({ id: item.id }).from(item).where(eq(item.assessmentId, id)).orderBy(asc(item.position)).then((rows) => rows);
  }

  /** Responses straight into the tables, every statement rated the same. */
  async function answers(id: string, group: string, n: number, rating: number) {
    const items = await db.select({ id: item.id, type: item.type }).from(item).where(eq(item.assessmentId, id));
    for (let k = 0; k < n; k++) {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag: group, submittedOn: "2026-12-17" }).returning();
      await db.insert(answer).values(items.filter((i) => i.type === "rating").map((i) => ({ responseId: r.id, itemId: i.id, rating })));
    }
  }

  async function rateSelf(orgId: string, id: string, rating: number) {
    const link = await issueSubjectLink(db, orgId, id);
    if (!link.ok) throw new Error();
    const items = await db.select({ id: item.id, type: item.type }).from(item).where(eq(item.assessmentId, id));
    const mine = Object.fromEntries(items.filter((i) => i.type === "rating").map((i) => [i.id, { rating }]));
    expect(await saveSelfRating(db, link.token, mine, true)).toEqual({ ok: true });
  }

  async function rerun(a: { orgId: string; id: string }) {
    const made = await createRerun(db, a.orgId, a.id);
    if (!made.ok) throw new Error(made.reason);
    expect(made.kind).toBe("feedback_360");
    expect(await changeAssessmentStatus(db, a.orgId, made.id, "open")).toBe("ok");
    return { ...a, id: made.id };
  }

  it("runs again for the same person with the raters carried over, unsent, and never the person", async () => {
    const a = await open360("carry");
    const added = await addRaters(db, a.orgId, a.id, [
      { email: mail("pat"), group: "peer", line: 1 },
      { email: mail("sam"), group: "manager", line: 2 },
      { email: mail("kim-carry"), group: "peer", line: 3 },
    ]);
    expect(added.ok).toBe(true);
    await changeAssessmentStatus(db, a.orgId, a.id, "close");

    const made = await createRerun(db, a.orgId, a.id);
    if (!made.ok) throw new Error();
    const [round] = await db.select().from(assessment).where(eq(assessment.id, made.id));
    expect(round).toMatchObject({ kind: "feedback_360", subjectPersonId: a.personId, parentAssessmentId: a.id, round: 2, status: "draft" });
    expect((await ratingItems(made.id)).length).toBe((await ratingItems(a.id)).length);
    const raters = await db.select().from(invite).where(eq(invite.assessmentId, made.id)).orderBy(asc(invite.email));
    expect(raters.map((r) => [r.email, r.groupTag, r.sentAt, r.used])).toEqual([
      [mail("pat"), "peer", null, false],
      [mail("sam"), "manager", null, false],
    ]);
    // New links: none of the earlier round's token hashes.
    const before = await db.select({ h: invite.tokenHash }).from(invite).where(eq(invite.assessmentId, a.id));
    expect(raters.some((r) => before.some((b) => b.h === r.tokenHash))).toBe(false);
    // Survey comparisons never read a 360.
    expect(await getComparison(db, a.orgId, made.id)).toMatchObject({ state: "withheld" });
  });

  it("shows nothing until both rounds have a report", async () => {
    const a = await open360("withheld");
    expect(await get360Comparison(db, a.orgId, a.id)).toEqual({ state: "none" });
    await answers(a.id, "peer", 5, 3);
    await changeAssessmentStatus(db, a.orgId, a.id, "close");
    const b = await rerun(a);
    await answers(b.id, "peer", 4, 4);
    await changeAssessmentStatus(db, b.orgId, b.id, "close");
    expect(await get360Comparison(db, b.orgId, b.id)).toEqual({ state: "withheld", round: 1 });

    // And while the new round is open, even with 5 answers.
    const c = await open360("withheld-open");
    await answers(c.id, "peer", 5, 3);
    await changeAssessmentStatus(db, c.orgId, c.id, "close");
    const d = await rerun(c);
    await answers(d.id, "peer", 6, 4);
    expect(await get360Comparison(db, d.orgId, d.id)).toEqual({ state: "withheld", round: 1 });
  });

  it("shows a group's change only if it was shown on its own in both rounds", async () => {
    const a = await open360("groups");
    // Round 1: Peers and Direct reports both show; Other raters (manager + 4 others) too.
    await answers(a.id, "peer", 5, 3);
    await answers(a.id, "direct_report", 5, 2);
    await answers(a.id, "manager", 1, 5);
    await answers(a.id, "other", 4, 3);
    await rateSelf(a.orgId, a.id, 4);
    await changeAssessmentStatus(db, a.orgId, a.id, "close");
    const first = await get360Results(db, a.orgId, a.id);
    if (first.state !== "ready") throw new Error();
    expect(first.groups.map((g) => g.key)).toEqual(["peer", "direct_report", "other_raters"]);

    // Round 2: only 4 direct reports answer, so they are folded in.
    const b = await rerun(a);
    await answers(b.id, "peer", 6, 4);
    await answers(b.id, "direct_report", 4, 1);
    await answers(b.id, "manager", 1, 5);
    await answers(b.id, "other", 4, 4);
    await rateSelf(b.orgId, b.id, 3);
    await changeAssessmentStatus(db, b.orgId, b.id, "close");
    const second = await get360Results(db, b.orgId, b.id);
    if (second.state !== "ready") throw new Error();
    expect(second.groups.some((g) => g.key === "direct_report")).toBe(false);

    const c = await get360Comparison(db, b.orgId, b.id);
    if (c.state !== "ready") throw new Error(c.state);
    expect(c.round).toBe(1);
    expect(c.groupsLeftOut).toBe(true);
    // No direct reports' change: they had 4 in round 2, so neither round's figure is used.
    expect(c.sets.map((s) => s.key)).not.toContain("direct_report");
    expect(c.sets[0].key).toBe("all");
    expect(c.sets.at(-1)?.key).toBe("self");
    expect(JSON.stringify(c)).not.toContain("Direct reports");

    // Every change is the difference of two figures already shown in the rounds.
    for (const s of c.sets) {
      const pick = (r: typeof first) =>
        s.key === "all" ? r.all : s.key === "self" ? r.self! : r.groups.find((g) => g.key === s.key)!.scores;
      expect(s.overall.before).toBe(pick(first).overall.mean);
      expect(s.overall.after).toBe(pick(second).overall.mean);
    }
    const peers = c.sets.find((s) => s.key === "peer")!;
    expect(peers.overall.change).toBeCloseTo(1, 2);
    const self = c.sets.find((s) => s.key === "self")!;
    expect(self.overall.change).toBeCloseTo(-1, 2);
  });

  it("leaves out a group that was small in the earlier round, and Other raters shown in one round only", async () => {
    const a = await open360("small-first");
    // Round 1: 4 peers (folded), Direct reports and Other raters (manager + 4 others) shown.
    await answers(a.id, "peer", 4, 2);
    await answers(a.id, "direct_report", 5, 3);
    await answers(a.id, "manager", 1, 5);
    await answers(a.id, "other", 4, 3);
    await changeAssessmentStatus(db, a.orgId, a.id, "close");
    const first = await get360Results(db, a.orgId, a.id);
    if (first.state !== "ready") throw new Error();
    expect(first.groups.map((g) => g.key)).not.toContain("peer");

    // Round 2: 5 peers and 5 direct reports, the manager alone outside them.
    const b = await rerun(a);
    await answers(b.id, "peer", 5, 4);
    await answers(b.id, "direct_report", 5, 3);
    await answers(b.id, "manager", 1, 1);
    const link = await issueSubjectLink(db, b.orgId, b.id);
    if (!link.ok) throw new Error();
    await changeAssessmentStatus(db, b.orgId, b.id, "close");
    const second = await get360Results(db, b.orgId, b.id);
    if (second.state !== "ready") throw new Error();
    expect(second.groups.map((g) => g.key)).not.toContain("other_raters");

    const c = await get360Comparison(db, b.orgId, b.id);
    if (c.state !== "ready") throw new Error(c.state);
    const keys = c.sets.map((s) => s.key);
    expect(keys).not.toContain("peer");
    expect(keys).not.toContain("other_raters");
    expect(JSON.stringify(c)).not.toMatch(/Peers|Other raters|Manager/);

    // The person sees the same comparison from their link.
    const mine = await getSubjectReport(db, link.token);
    if (mine.state !== "ok") throw new Error();
    expect(mine.change).toEqual(c);
  });

  it("finds the person's open plan and its goals, for the practitioner to record progress", async () => {
    const a = await open360("plan");
    expect(await planFor360(db, a.orgId, a.id)).toBeNull();
    const planId = await createPlan(db, a.orgId, a.personId, { title: "Plan", reviewOn: null });
    if (!planId) throw new Error();
    await addGoal(db, a.orgId, planId, { competency: "Coaching", currentLevel: 2, targetLevel: 4, why: "" });
    expect(await planFor360(db, a.orgId, a.id)).toEqual({ id: planId, goals: ["Coaching"] });
    const other = await open360("plan-other");
    expect(await planFor360(db, other.orgId, a.id)).toBeNull();
  });
});
