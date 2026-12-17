/**
 * 360 results: the rater-group floor, the fold into Other raters, the manager
 * never on their own, no word-for-word comments, the self-rating kept apart,
 * and freezing. Database tests skip without DATABASE_URL (always run in CI).
 */
import { readFileSync } from "node:fs";
import { asc, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, item, organization, response, user } from "@/db/schema";
import { changeAssessmentStatus } from "./assessments";
import { issueSubjectLink, list360Templates, saveSelfRating, start360 } from "./feedback";
import { get360Results, setsToShow } from "./feedback-results";
import { createOrganizationForUser } from "./organizations";
import { addPerson } from "./people";
import { getResults } from "./results";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("setsToShow", () => {
  const c = (key: "peer" | "direct_report" | "other_raters", n: number, managers = 0) => ({ key, n, managers });
  it("needs 5 in a set and 0 or 5+ left over", () => {
    expect([...setsToShow([c("peer", 4), c("direct_report", 0), c("other_raters", 1, 1)])]).toEqual([]);
    expect([...setsToShow([c("peer", 5), c("direct_report", 0), c("other_raters", 0)])]).toEqual(["peer"]);
    // One small group left over: the smallest shown group is folded in.
    expect([...setsToShow([c("peer", 5), c("direct_report", 6), c("other_raters", 1, 0)])]).toEqual(["direct_report"]);
  });

  it("never leaves the manager alone outside the shown sets, whatever their number", () => {
    // 1 manager, 5 peers, 5 direct reports: showing both groups would leave the manager.
    // Direct reports are folded in, so All minus Peers is 6 people.
    expect([...setsToShow([c("peer", 5), c("direct_report", 5), c("other_raters", 1, 1)])]).toEqual(["peer"]);
    // 1 manager and 10 peers: peers can't show, or All minus Peers is the manager.
    expect(setsToShow([c("peer", 10), c("direct_report", 0), c("other_raters", 1, 1)]).size).toBe(0);
    // 6 managers beside 5 peers: still the manager alone by subtraction.
    expect(setsToShow([c("peer", 5), c("direct_report", 0), c("other_raters", 6, 6)]).size).toBe(0);
    // Other raters made only of managers never shows.
    expect(setsToShow([c("peer", 5), c("direct_report", 5), c("other_raters", 5, 5)]).has("other_raters")).toBe(false);
  });

  it("shows Other raters with the manager mixed in, but never alone", () => {
    expect([...setsToShow([c("peer", 5), c("direct_report", 0), c("other_raters", 5, 1)])].sort()).toEqual(["other_raters", "peer"]);
    expect([...setsToShow([c("peer", 0), c("direct_report", 0), c("other_raters", 8, 1)])]).toEqual([]);
  });

  it("counts what can never show as left over", () => {
    expect([...setsToShow([c("peer", 5)], { n: 3, managers: 0 })]).toEqual([]);
    expect([...setsToShow([c("peer", 5)], { n: 5, managers: 5 })]).toEqual([]);
    expect([...setsToShow([c("peer", 5)], { n: 5, managers: 1 })]).toEqual(["peer"]);
  });
});

describe("360 results code", () => {
  const src = readFileSync("src/lib/data/feedback-results.ts", "utf8");
  it("returns themes without their example comments", () => {
    expect(src).toMatch(/themeComments\(comments\)\.map\(\(\{ name, count: n, keywords \}\)/);
    expect(src).not.toMatch(/examples/);
  });
});

describe.skipIf(!hasDb)("360 results (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@results360.test`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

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
    const items = await db
      .select({ id: item.id, type: item.type })
      .from(item)
      .where(eq(item.assessmentId, started.id))
      .orderBy(asc(item.position));
    return { orgId, id: started.id, ratings: items.filter((i) => i.type === "rating"), comments: items.filter((i) => i.type === "comment") };
  }

  /** Add responses straight to the tables, as submitted surveys leave them. */
  async function answers(
    a: { id: string; ratings: { id: string }[]; comments: { id: string }[] },
    group: string,
    n: number,
    rating: number,
    opts: { comment?: string; only?: number } = {},
  ) {
    for (let k = 0; k < n; k++) {
      const [r] = await db.insert(response).values({ assessmentId: a.id, groupTag: group, submittedOn: "2026-12-17" }).returning();
      const rated = opts.only === undefined ? a.ratings : a.ratings.slice(0, opts.only);
      await db.insert(answer).values([
        ...a.ratings.map((i) => ({ responseId: r.id, itemId: i.id, rating: rated.includes(i) ? rating : null, dontKnow: !rated.includes(i) })),
        ...(opts.comment ? [{ responseId: r.id, itemId: a.comments[0].id, rating: null, comment: opts.comment }] : []),
      ]);
    }
  }

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  /** Close the 360 and read its results, which must be ready. */
  async function closedResults(a: { orgId: string; id: string }) {
    await changeAssessmentStatus(db, a.orgId, a.id, "close");
    const r = await get360Results(db, a.orgId, a.id);
    if (r.state !== "ready") throw new Error(r.state);
    return r;
  }
  const itemMean = (scores: { competencies: { items: { itemId: string; mean: number | null }[] }[] }, itemId: string) =>
    scores.competencies.flatMap((c) => c.items).find((i) => i.itemId === itemId)!.mean;

  it("shows only the count while open or under 5, then All raters once closed with 5", async () => {
    const a = await open360("floor");
    await answers(a, "peer", 4, 4);
    await changeAssessmentStatus(db, a.orgId, a.id, "close");
    expect(await get360Results(db, a.orgId, a.id)).toMatchObject({ state: "locked", responses: 4, needed: 5 });

    const b = await open360("floor-5");
    await answers(b, "peer", 4, 4);
    await answers(b, "manager", 1, 2);
    // Open: the count only, however many answered.
    expect(await get360Results(db, b.orgId, b.id)).toEqual({ state: "locked", name: expect.any(String), responses: 5, needed: 5, open: true });
    const r = await closedResults(b);
    expect(r.responses).toBe(5);
    expect(r.groups).toEqual([]);
    expect(r.all.overall.mean).toBeCloseTo((4 * 4 + 2) / 5, 2);
    // Survey readers never see it.
    expect(await getResults(db, b.orgId, b.id)).toEqual({ state: "not-found" });
  });

  it("folds a small group so the manager can't be worked out, and mixes the manager into Other raters", async () => {
    const a = await open360("manager");
    await answers(a, "manager", 1, 1);
    await answers(a, "peer", 5, 4);
    await answers(a, "direct_report", 5, 5);
    // All minus both groups would be the manager, so Direct reports are folded in.
    expect((await closedResults(a)).groups.map((g) => g.key)).toEqual(["peer"]);

    const b = await open360("manager-mixed");
    await answers(b, "manager", 1, 1);
    await answers(b, "peer", 5, 4);
    await answers(b, "direct_report", 5, 5);
    await answers(b, "other", 4, 3);
    const more = await closedResults(b);
    expect(more.groups.map((g) => [g.label, g.scores.responses])).toEqual([
      ["Peers", 5],
      ["Direct reports", 5],
      ["Other raters", 5],
    ]);
    expect(more.groups.find((g) => g.key === "other_raters")!.scores.overall.mean).toBeCloseTo((1 + 4 * 3) / 5, 2);
    expect(JSON.stringify(more)).not.toMatch(/"Manager"/);
  });

  it("hides exactly one small group, and per statement anything that would give a group or the manager away", async () => {
    const a = await open360("one-small");
    await answers(a, "peer", 6, 4);
    await answers(a, "direct_report", 2, 1);
    expect((await closedResults(a)).groups).toEqual([]);

    // Direct reports rated only the first statement: shown there, hidden elsewhere.
    const b = await open360("per-statement");
    await answers(b, "peer", 5, 4);
    await answers(b, "other", 5, 2);
    await answers(b, "direct_report", 5, 5, { only: 1 });
    const s = await closedResults(b);
    expect(s.groups.map((g) => g.key)).toEqual(["peer", "direct_report", "other_raters"]);
    const [first, second] = [b.ratings[0].id, b.ratings[1].id];
    const group = (key: string) => s.groups.find((g) => g.key === key)!.scores;
    expect(itemMean(group("direct_report"), first)).toBe(5);
    expect(itemMean(group("direct_report"), second)).toBeNull();
    expect(itemMean(group("peer"), second)).toBe(4);

    // 4 ratings on a statement in a group: hidden there; 5: shown.
    const c = await open360("item-floor");
    await answers(c, "peer", 4, 4);
    await answers(c, "peer", 1, 4, { only: 1 });
    await answers(c, "other", 5, 2);
    const t = await closedResults(c);
    const peers = t.groups.find((g) => g.key === "peer")!.scores;
    expect(itemMean(peers, c.ratings[0].id)).toBe(4);
    expect(itemMean(peers, c.ratings[1].id)).toBeNull();

    // A statement only the manager rated is left out of All raters too; and per
    // statement, ratings outside the shown sets can't be the manager's alone.
    const d = await open360("manager-only");
    await answers(d, "manager", 1, 1);
    await answers(d, "peer", 5, 4, { only: 1 });
    await answers(d, "direct_report", 5, 5, { only: 1 });
    const u = await closedResults(d);
    expect(itemMean(u.all, d.ratings[1].id)).toBeNull();
    expect(u.groups.map((g) => g.key)).toEqual(["peer"]);
    expect(itemMean(u.groups[0].scores, d.ratings[0].id)).toBe(4);
  });

  it("keeps comments to theme names and counts with 5 or more, and the self-rating apart, then freezes at close", async () => {
    const few = await open360("few-comments");
    await answers(few, "peer", 4, 4, { comment: "Kim is a great listener" });
    await answers(few, "peer", 1, 4);
    expect((await closedResults(few)).themes).toEqual([]);

    const a = await open360("themes");
    await answers(a, "peer", 5, 4, { comment: "Kim is a great listener and communicates clearly in meetings" });
    const link = await issueSubjectLink(db, a.orgId, a.id);
    if (!link.ok) throw new Error();
    const mine = Object.fromEntries(a.ratings.map((i) => [i.id, { rating: 1 }]));
    expect(await saveSelfRating(db, link.token, mine, true)).toEqual({ ok: true });

    const r = await closedResults(a);
    expect(JSON.stringify(r)).not.toContain("great listener");
    expect(r.themes.length).toBeGreaterThan(0);
    expect(r.themes[0].themes[0]).toEqual({ name: expect.any(String), count: expect.any(Number), keywords: expect.any(Array) });
    // Every count shown is 5 or more; smaller themes have no count.
    for (const t of r.themes.flatMap((q) => q.themes)) expect(t.count === null || t.count >= 5).toBe(true);
    expect(r.self?.overall.mean).toBe(1);
    expect(r.all.overall.mean).toBe(4);
    expect(r.responses).toBe(5);
    expect(r.frozenAt).toEqual(expect.any(String));
    // Rows added after close don't move the frozen figures.
    await answers(a, "peer", 5, 1);
    expect(await get360Results(db, a.orgId, a.id)).toEqual(r);
    const [row] = await db.select({ frozen: assessment.frozenResults }).from(assessment).where(eq(assessment.id, a.id));
    expect(JSON.stringify(row.frozen)).not.toContain("great listener");
  });

  it("after a reopen, keeps the earlier figures if a new group would show or a statement moved by 1-4", async () => {
    // Closed with Peers 5, Direct reports 5 and the manager: All raters and Peers show.
    const a = await open360("reopen-new-group");
    await answers(a, "manager", 1, 1);
    await answers(a, "peer", 5, 4);
    await answers(a, "direct_report", 5, 5);
    const before = await closedResults(a);
    expect(before.groups.map((g) => g.key)).toEqual(["peer"]);
    // 5 Others answer after reopening: Direct reports and Other raters would now show,
    // and the earlier All raters minus them would be the manager. The old figures stay.
    await changeAssessmentStatus(db, a.orgId, a.id, "reopen");
    await answers(a, "other", 5, 3);
    const after = await closedResults(a);
    expect(after.responses).toBe(11);
    expect(after.groups.map((g) => g.key)).toEqual(["peer"]);

    // Peers moved by 5 responses but by 1 rating on the first statement: the old figures stay.
    const b = await open360("reopen-statement");
    await answers(b, "peer", 5, 4);
    await answers(b, "other", 5, 2);
    const first = await closedResults(b);
    await changeAssessmentStatus(db, b.orgId, b.id, "reopen");
    await answers(b, "peer", 4, 3, { only: 0 });
    await answers(b, "peer", 1, 1, { only: 1 });
    const second = await closedResults(b);
    expect(second.responses).toBe(10);
    expect(itemMean(second.all, b.ratings[0].id)).toBe(itemMean(first.all, b.ratings[0].id));

    // 5 more peers rating everything: new figures.
    const c = await open360("reopen-ok");
    await answers(c, "peer", 5, 4);
    await answers(c, "other", 5, 2);
    await closedResults(c);
    await changeAssessmentStatus(db, c.orgId, c.id, "reopen");
    await answers(c, "peer", 5, 5);
    const moved = await closedResults(c);
    expect(moved.responses).toBe(15);
    expect(moved.groups.find((g) => g.key === "peer")!.scores.responses).toBe(10);
  });

  it("is only for 360s in the caller's organization", async () => {
    const a = await open360("org");
    const b = await open360("org-other");
    expect(await get360Results(db, b.orgId, a.id)).toEqual({ state: "not-found" });
  });
});
