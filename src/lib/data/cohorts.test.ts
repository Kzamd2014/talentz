/**
 * Cohort 360 roll-ups: 5+ people with finished 360s, cohort-level figures
 * only, the subtraction rule across cohorts (logged, so deleting a cohort
 * doesn't lift it), change from reruns, and managers' 5-person rule.
 * Database tests skip without DATABASE_URL (always run in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, cohortView, item, managerTeam, organization, person, response, team, user } from "@/db/schema";
import { changeAssessmentStatus } from "./assessments";
import {
  createCohort,
  deleteCohort,
  getCohort,
  getCohortRollup,
  getManagerCohortRollup,
  listCohorts,
  listManagerCohorts,
  cellsSafe,
  rollUp,
  updateCohort,
} from "./cohorts";
import { list360Templates, start360 } from "./feedback";
import { createOrganizationForUser } from "./organizations";
import { addPerson, exportPerson } from "./people";
import { createRerun } from "./reruns";
import { score } from "@/lib/scoring/score";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("cellsSafe", () => {
  const ids = (n: number, from = 0) => Array.from({ length: n }, (_, k) => `a${from + k}`);
  it("allows sets whose every cell holds 5 or more", () => {
    expect(cellsSafe([ids(5), ids(5)])).toBe(true);
    expect(cellsSafe([ids(5), ids(10)])).toBe(true);
    expect(cellsSafe([ids(5), ids(5, 5)])).toBe(true);
  });
  it("refuses 1-4 added, dropped or swapped", () => {
    expect(cellsSafe([ids(5), ids(6)])).toBe(false);
    expect(cellsSafe([ids(9), ids(5)])).toBe(false);
    expect(cellsSafe([ids(5), [...ids(4), "rerun"]])).toBe(false);
    expect(cellsSafe([ids(5), [...ids(4), ...ids(5, 10)]])).toBe(false);
  });
  it("refuses three sets that only together isolate one person", () => {
    const a = ids(5);
    const b = ids(5, 5);
    // A+p, B+p, A+B+p: each pair looks fine, but 6·m1 + 6·m2 − 11·m3 is p.
    expect(cellsSafe([[...a, "p"], [...b, "p"]])).toBe(false);
    expect(cellsSafe([[...a, ...b], [...a, "p"]])).toBe(false);
    // With p in a cell of 5, the same three are fine.
    const ps = ids(5, 20);
    expect(cellsSafe([[...a, ...ps], [...b, ...ps], [...a, ...b, ...ps]])).toBe(true);
  });
});

describe("rollUp", () => {
  const comps = [{ id: "c1", name: "Listening", targetLevel: 4 }];
  const items = [{ id: "i1", competencyId: "c1", type: "rating" as const }];
  const person = (rating: number) =>
    score(comps, items, Array.from({ length: 5 }, () => ({ groupTag: null, answers: [{ itemId: "i1", rating, dontKnow: false, comment: null }] })));
  it("returns cohort averages, gaps and a spread, never one person's figure", () => {
    const r = rollUp([1, 2, 3, 4, 5].map((n) => ({ scores: person(n) })));
    expect(r.competencies).toEqual([{ name: "Listening", mean: 3, target: 4, gap: 1, spread: 1.41 }]);
    expect(r.overall).toMatchObject({ mean: 3, spread: 1.41 });
    expect(r.responses).toBe(25);
    expect(Object.keys(r.competencies[0]).sort()).toEqual(["gap", "mean", "name", "spread", "target"]);
  });
});

describe.skipIf(!hasDb)("cohort roll-ups (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@cohorts.test`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  async function org(name: string) {
    const owner = crypto.randomUUID();
    await db.insert(user).values({ id: owner, name: "", email: mail(name) });
    userIds.push(owner);
    const orgId = await createOrganizationForUser(db, owner, `Org ${name}`);
    orgIds.push(orgId);
    const set = (await list360Templates(db, orgId)).find((t) => t.name === "Leadership 360")!;
    return { orgId, templateId: set.id };
  }

  /** Answers straight into the tables, every statement rated the same, then closed. */
  async function finish(orgId: string, id: string, raters: number, rating: number, opts: { reopened?: boolean } = {}) {
    if (!opts.reopened) expect(await changeAssessmentStatus(db, orgId, id, "open")).toBe("ok");
    const items = await db.select({ id: item.id, type: item.type }).from(item).where(eq(item.assessmentId, id));
    for (let k = 0; k < raters; k++) {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag: "peer", submittedOn: "2026-12-17" }).returning();
      await db.insert(answer).values(items.filter((i) => i.type === "rating").map((i) => ({ responseId: r.id, itemId: i.id, rating })));
    }
    await changeAssessmentStatus(db, orgId, id, "close");
  }

  /** People, each with a finished 360 rated `rating` by `raters` people. */
  async function people(o: { orgId: string; templateId: string }, tag: string, ratings: number[], opts: { raters?: number; teamId?: string } = {}) {
    const out: { personId: string; assessmentId: string }[] = [];
    for (const [n, rating] of ratings.entries()) {
      const p = await addPerson(db, o.orgId, { name: `P ${tag}${n}`, email: mail(`${tag}${n}`), jobTitle: null, teamId: opts.teamId ?? null });
      if (!p.ok) throw new Error(p.reason);
      const s = await start360(db, o.orgId, { personId: p.id, templateId: o.templateId });
      if (!s.ok) throw new Error();
      await finish(o.orgId, s.id, opts.raters ?? 5, rating);
      out.push({ personId: p.id, assessmentId: s.id });
    }
    return out;
  }

  it("needs 5 people with finished 360s, and shows only cohort figures", async () => {
    const o = await org("floor");
    const four = await people(o, "a", [2, 3, 4, 5]);
    const small = await people(o, "s", [1], { raters: 4 });
    const made = await createCohort(db, o.orgId, { name: "Program", personIds: [...four, ...small].map((p) => p.personId) });
    if (!made.ok) throw new Error();
    // The person with 4 raters has no report, so isn't counted.
    expect(await getCohortRollup(db, o.orgId, made.id)).toEqual({ state: "too-few", name: "Program", members: 5, people: 4, needed: 5 });

    const fifth = await people(o, "b", [1]);
    const all = [...four, ...small, ...fifth].map((p) => p.personId);
    expect(await updateCohort(db, o.orgId, made.id, { name: "Program", personIds: all })).toEqual({ ok: true, id: made.id });
    const r = await getCohortRollup(db, o.orgId, made.id);
    if (r.state !== "ready") throw new Error(r.state);
    expect(r).toMatchObject({ members: 6, people: 5, responses: 25 });
    expect(r.overall.mean).toBe(3);
    expect(r.competencies.length).toBeGreaterThan(0);
    for (const c of r.competencies) expect(c).toMatchObject({ mean: 3, spread: 1.41 });
    // Nothing per person: no ids, names or a figure equal to one person's alone.
    const text = JSON.stringify(r);
    for (const p of all) expect(text).not.toContain(p);
    expect(text).not.toContain("P a0");
    expect(r.change).toEqual({ state: "none" });
  });

  it("reads only already-shown roll-ups with onlyShown, logging nothing (impact dashboard)", async () => {
    const o = await org("only-shown");
    const base = await people(o, "x", [2, 3, 4, 4, 5]);
    const a = await createCohort(db, o.orgId, { name: "A", personIds: base.map((p) => p.personId) });
    if (!a.ok) throw new Error();
    expect((await getCohortRollup(db, o.orgId, a.id, { onlyShown: true })).state).toBe("withheld");
    expect(await db.select().from(cohortView).where(eq(cohortView.orgId, o.orgId))).toHaveLength(0);
    expect((await getCohortRollup(db, o.orgId, a.id)).state).toBe("ready");
    expect((await getCohortRollup(db, o.orgId, a.id, { onlyShown: true })).state).toBe("ready");
  });

  it("never shows two roll-ups that differ by 1-4 people, even after one is deleted", async () => {
    const o = await org("subtract");
    const base = await people(o, "x", [2, 3, 4, 4, 5]);
    const extra = await people(o, "y", [1, 2, 3, 4, 5]);
    const a = await createCohort(db, o.orgId, { name: "A", personIds: base.map((p) => p.personId) });
    const b = await createCohort(db, o.orgId, { name: "B", personIds: [...base, extra[0]].map((p) => p.personId) });
    if (!a.ok || !b.ok) throw new Error();
    expect((await getCohortRollup(db, o.orgId, a.id)).state).toBe("ready");
    // B is A plus one person: A minus B would be that person's scores.
    expect(await getCohortRollup(db, o.orgId, b.id)).toMatchObject({ state: "withheld", people: 6 });
    expect(await deleteCohort(db, o.orgId, a.id)).toBe(true);
    expect((await getCohortRollup(db, o.orgId, b.id)).state).toBe("withheld");
    // Five more people than A: safe.
    expect(await updateCohort(db, o.orgId, b.id, { name: "B", personIds: [...base, ...extra].map((p) => p.personId) })).toMatchObject({ ok: true });
    expect((await getCohortRollup(db, o.orgId, b.id)).state).toBe("ready");
    // A shown set shows again, but 1-4 dropped from it doesn't.
    const c = await createCohort(db, o.orgId, { name: "C", personIds: base.map((p) => p.personId) });
    const d = await createCohort(db, o.orgId, { name: "D", personIds: [...base, ...extra.slice(1)].map((p) => p.personId) });
    if (!c.ok || !d.ok) throw new Error();
    expect((await getCohortRollup(db, o.orgId, c.id)).state).toBe("ready");
    expect((await getCohortRollup(db, o.orgId, d.id)).state).toBe("withheld");
  });

  it("refuses a third roll-up that, with two shown ones, would isolate one person", async () => {
    const o = await org("three");
    const a = await people(o, "ta", [2, 3, 4, 4, 5]);
    const b = await people(o, "tb", [1, 2, 3, 4, 5]);
    const [p] = await people(o, "tp", [3]);
    const ids = (list: { personId: string }[]) => list.map((x) => x.personId);
    const s1 = await createCohort(db, o.orgId, { name: "A+p", personIds: ids([...a, p]) });
    const s2 = await createCohort(db, o.orgId, { name: "B+p", personIds: ids([...b, p]) });
    const s3 = await createCohort(db, o.orgId, { name: "A+B+p", personIds: ids([...a, ...b, p]) });
    if (!s1.ok || !s2.ok || !s3.ok) throw new Error();
    // A+p and A+B+p alone only give B's total, so both show.
    expect((await getCohortRollup(db, o.orgId, s1.id)).state).toBe("ready");
    expect((await getCohortRollup(db, o.orgId, s3.id)).state).toBe("ready");
    // B+p beside them would give p: 6·(A+p) + 6·(B+p) − 11·(A+B+p).
    expect((await getCohortRollup(db, o.orgId, s2.id)).state).toBe("withheld");
  });

  it("treats a 360 whose figures moved after a reopen as a new one", async () => {
    const o = await org("reopen");
    const ps = await people(o, "r", [2, 3, 3, 4, 4, 5, 5, 3, 2, 4]);
    const made = await createCohort(db, o.orgId, { name: "Program", personIds: ps.map((p) => p.personId) });
    if (!made.ok) throw new Error();
    const before = await getCohortRollup(db, o.orgId, made.id);
    if (before.state !== "ready") throw new Error();
    // Five more raters for one person, then closed again: their figures move.
    expect(await changeAssessmentStatus(db, o.orgId, ps[0].assessmentId, "reopen")).toBe("ok");
    await finish(o.orgId, ps[0].assessmentId, 5, 5, { reopened: true });
    expect(await getCohortRollup(db, o.orgId, made.id)).toMatchObject({ state: "withheld" });
  });

  it("shows change once 5 people have a finished rerun, and pauses the scores while 1-4 have", async () => {
    const o = await org("change");
    const ps = await people(o, "c", [2, 2, 3, 3, 4]);
    const made = await createCohort(db, o.orgId, { name: "Program", personIds: ps.map((p) => p.personId) });
    if (!made.ok) throw new Error();
    expect((await getCohortRollup(db, o.orgId, made.id)).state).toBe("ready");

    const reruns: string[] = [];
    for (const [n, p] of ps.entries()) {
      const r = await createRerun(db, o.orgId, p.assessmentId);
      if (!r.ok) throw new Error();
      await finish(o.orgId, r.id, 5, [3, 3, 4, 4, 5][n]);
      reruns.push(r.id);
      const got = await getCohortRollup(db, o.orgId, made.id);
      // One person's rerun swapped in would show their change: paused until 5.
      if (n < 4) expect(got.state).toBe("withheld");
      else {
        if (got.state !== "ready") throw new Error(got.state);
        expect(got.overall.mean).toBe(3.8);
        expect(got.change).toMatchObject({ state: "ready", people: 5, overall: 1 });
      }
    }
  });

  it("never lets change and earlier scores together isolate someone who left", async () => {
    const o = await org("cross");
    const ps = await people(o, "k", [2, 2, 3, 3, 4, 5]);
    const made = await createCohort(db, o.orgId, { name: "Program", personIds: ps.map((p) => p.personId) });
    if (!made.ok) throw new Error();
    expect((await getCohortRollup(db, o.orgId, made.id)).state).toBe("ready");
    for (const p of ps.slice(0, 5)) {
      const r = await createRerun(db, o.orgId, p.assessmentId);
      if (!r.ok) throw new Error();
      await finish(o.orgId, r.id, 5, 4);
    }
    // The sixth person leaves the cohort: round 1 totals of the five plus the first roll-up would give theirs.
    await updateCohort(db, o.orgId, made.id, { name: "Program", personIds: ps.slice(0, 5).map((p) => p.personId) });
    const r = await getCohortRollup(db, o.orgId, made.id);
    if (r.state !== "ready") throw new Error(r.state);
    expect(r.change).toEqual({ state: "withheld", people: 5 });
  });

  it("shows managers only roll-ups covering 5 of their people, without the member list", async () => {
    const o = await org("managers");
    const [t] = await db.insert(team).values({ orgId: o.orgId, name: `Sales ${run}` }).returning();
    const mine = await people(o, "m", [3, 3, 3, 3], { teamId: t.id });
    const others = await people(o, "o", [4, 4]);
    const manager = crypto.randomUUID();
    await db.insert(user).values({ id: manager, name: "M", email: mail("mgr"), organizationId: o.orgId, organizationRole: "manager" });
    userIds.push(manager);
    await db.insert(managerTeam).values({ userId: manager, teamId: t.id });
    const made = await createCohort(db, o.orgId, { name: "Program", personIds: [...mine, ...others].map((p) => p.personId) });
    if (!made.ok) throw new Error();
    // 4 of the 6 are on their team.
    expect(await listManagerCohorts(db, o.orgId, manager)).toEqual([]);
    expect(await getManagerCohortRollup(db, o.orgId, manager, made.id)).toEqual({ state: "not-found" });

    const fifth = await people(o, "n", [3], { teamId: t.id });
    await updateCohort(db, o.orgId, made.id, { name: "Program", personIds: [...mine, ...others, ...fifth].map((p) => p.personId) });
    expect(await listManagerCohorts(db, o.orgId, manager)).toEqual([{ id: made.id, name: "Program" }]);
    const r = await getManagerCohortRollup(db, o.orgId, manager, made.id);
    // No rater numbers or members without a finished 360 for managers.
    expect(r).toMatchObject({ state: "ready", people: 7, members: 7, responses: null });
    expect(JSON.stringify(r)).not.toContain("P m0");
    // A manager on the people list knows their own 360: it's left out, and the 6 left can't show beside the 7.
    await db.update(person).set({ email: mail("mgr") }).where(eq(person.id, mine[1].personId));
    expect(await getManagerCohortRollup(db, o.orgId, manager, made.id)).toEqual({ state: "unavailable", name: "Program" });
    await db.update(person).set({ email: mail("m1") }).where(eq(person.id, mine[1].personId));
    // A report shared with the manager is known to them: it's left out, and the 4 left can't show.
    const [shared] = await db.select({ id: assessment.id }).from(assessment).where(eq(assessment.subjectPersonId, mine[0].personId));
    await db.update(assessment).set({ reportSharedWithManager: true, reportSharedTeamId: t.id }).where(eq(assessment.id, shared.id));
    expect(await getManagerCohortRollup(db, o.orgId, manager, made.id)).toEqual({ state: "unavailable", name: "Program" });
    expect((await getCohortRollup(db, o.orgId, made.id)).state).toBe("ready");
    // Another organization's manager sees nothing.
    const other = await org("managers-other");
    expect(await getManagerCohortRollup(db, other.orgId, manager, made.id)).toEqual({ state: "not-found" });
  });

  it("keeps leaving out people whose report a manager may have read, after they move team or stop sharing", async () => {
    const o = await org("moved");
    const [was, now] = await db.insert(team).values([{ orgId: o.orgId, name: `Wards ${run}` }, { orgId: o.orgId, name: `Ward care ${run}` }]).returning();
    const five = await people(o, "w", [3, 3, 4, 3, 2], { teamId: was.id });
    const manager = crypto.randomUUID();
    await db.insert(user).values({ id: manager, name: "M", email: mail("wards"), organizationId: o.orgId, organizationRole: "manager" });
    userIds.push(manager);
    await db.insert(managerTeam).values([was, now].map((t) => ({ userId: manager, teamId: t.id })));
    const made = await createCohort(db, o.orgId, { name: "Program", personIds: five.map((p) => p.personId) });
    if (!made.ok) throw new Error();
    const four = inArray(assessment.subjectPersonId, five.slice(0, 4).map((p) => p.personId));
    await db.update(assessment).set({ reportSharedWithManager: true, reportSharedTeamId: was.id, reportSharingChangedAt: new Date() }).where(four);
    const hidden = { state: "unavailable", name: "Program" };
    expect(await getManagerCohortRollup(db, o.orgId, manager, made.id)).toEqual(hidden);
    // The department is renamed in the staff directory, so everyone moves and sharing stops.
    await db.update(person).set({ teamId: now.id }).where(eq(person.teamId, was.id));
    expect(await getManagerCohortRollup(db, o.orgId, manager, made.id)).toEqual(hidden);
    await db.update(assessment).set({ reportSharedWithManager: false, reportSharedTeamId: null }).where(four);
    expect(await getManagerCohortRollup(db, o.orgId, manager, made.id)).toEqual(hidden);
    // Five whose reports nobody was shown can still be.
    const fresh = await people(o, "f", [3, 3, 4, 4], { teamId: now.id });
    await updateCohort(db, o.orgId, made.id, { name: "Program", personIds: [...five, ...fresh].map((p) => p.personId) });
    expect(await getManagerCohortRollup(db, o.orgId, manager, made.id)).toMatchObject({ state: "ready", people: 5 });
  });

  it("keeps cohorts to the organization's own people", async () => {
    const o = await org("own");
    const other = await org("own-other");
    const [theirs] = await people(other, "t", [3]);
    expect(await createCohort(db, o.orgId, { name: "X", personIds: [theirs.personId] })).toEqual({ ok: false, reason: "people" });
    expect(await createCohort(db, o.orgId, { name: " ", personIds: [] })).toEqual({ ok: false, reason: "name" });
    const [mine] = await people(o, "e", [3]);
    await createCohort(db, o.orgId, { name: "Leadership program", personIds: [mine.personId] });
    expect((await exportPerson(db, o.orgId, mine.personId))?.cohorts).toEqual(["Leadership program"]);
    const made = await createCohort(db, o.orgId, { name: "Empty", personIds: [] });
    if (!made.ok) throw new Error();
    expect((await listCohorts(db, o.orgId)).find((c) => c.id === made.id)).toEqual({ id: made.id, name: "Empty", members: 0, createdAt: expect.any(Date) });
    expect(await getCohort(db, other.orgId, made.id)).toBeNull();
    expect(await getCohortRollup(db, other.orgId, made.id)).toEqual({ state: "not-found" });
    expect(await updateCohort(db, other.orgId, made.id, { name: "Y", personIds: [] })).toEqual({ ok: false, reason: "not-found" });
    expect(await deleteCohort(db, other.orgId, made.id)).toBe(false);
  });
});
