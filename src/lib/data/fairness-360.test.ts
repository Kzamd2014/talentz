/**
 * The 360 fairness check: groups of 5+, the "Worth a look" rule (0.5+ gap,
 * 8+ people each side), and the cohort view log holding back groupings that
 * could be subtracted. Database tests skip without DATABASE_URL.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, item, organization, person, response, selfRating, user } from "@/db/schema";
import { changeAssessmentStatus } from "./assessments";
import { createCohort } from "./cohorts";
import { getFairness360, isFlagged, rows360 } from "./fairness-360";
import { OTHER } from "./fairness-check";
import { list360Templates, start360 } from "./feedback";
import { createOrganizationForUser } from "./organizations";
import { addPerson } from "./people";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("isFlagged", () => {
  it("needs a gap of 0.5 or more and 8 or more people on each side", () => {
    expect(isFlagged(-0.5, 8, 8)).toBe(true);
    expect(isFlagged(0.49, 8, 8)).toBe(false);
    expect(isFlagged(1.5, 7, 20)).toBe(false);
    expect(isFlagged(1.5, 20, 7)).toBe(false);
  });
});

describe("rows360", () => {
  const p = (n: number, group: string, value: number, from = 0) => Array.from({ length: n }, (_, k) => ({ key: `${group}${from + k}`, value, group }));

  it("compares groups of 5+ with everyone else and flags only big gaps in big groups", () => {
    const built = rows360([...p(8, "A", 2), ...p(8, "B", 3)])!;
    expect(built.rows).toEqual([
      { group: "A", other: false, people: 8, value: 2, rest: 3, gap: -1, flag: true },
      { group: "B", other: false, people: 8, value: 3, rest: 2, gap: 1, flag: true },
    ]);
    expect(built.sets.map((s) => s.length)).toEqual([8, 8, 16]);
  });

  it("small groups that must not flag: under 8 people on a side, or folded into Other", () => {
    const small = rows360([...p(5, "A", 1), ...p(5, "B", 5)])!;
    expect(small.rows.every((r) => !r.flag)).toBe(true);
    const folded = rows360([...p(9, "A", 3), ...p(3, "B", 1), ...p(2, "C", 1)])!;
    expect(folded.rows.map((r) => [r.group, r.people, r.flag])).toEqual([["A", 9, false], [OTHER, 5, false]]);
    expect(rows360([...p(9, "A", 3), ...p(4, "B", 1)])).toBeNull();
  });
});

describe.skipIf(!hasDb)("360 fairness check (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@fairness360.test`;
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

  /** People with a finished 360: every statement rated `rating` by 5 raters, and by themselves `self`. */
  async function people(o: { orgId: string; templateId: string }, tag: string, n: number, rating: number, self: number | null, extra: { level?: string; location?: string } = {}) {
    const ids: string[] = [];
    for (let k = 0; k < n; k++) {
      const p = await addPerson(db, o.orgId, { name: `Rated ${tag}${k}`, email: mail(`${tag}${k}`), jobTitle: null, teamId: null });
      if (!p.ok) throw new Error(p.reason);
      await db.update(person).set({ level: extra.level ?? null, location: extra.location ?? null }).where(eq(person.id, p.id));
      const s = await start360(db, o.orgId, { personId: p.id, templateId: o.templateId });
      if (!s.ok) throw new Error();
      expect(await changeAssessmentStatus(db, o.orgId, s.id, "open")).toBe("ok");
      const items = (await db.select({ id: item.id, type: item.type }).from(item).where(eq(item.assessmentId, s.id))).filter((i) => i.type === "rating");
      for (let r = 0; r < 5; r++) {
        const [resp] = await db.insert(response).values({ assessmentId: s.id, groupTag: "peer", submittedOn: "2026-12-17" }).returning();
        await db.insert(answer).values(items.map((i) => ({ responseId: resp.id, itemId: i.id, rating })));
      }
      if (self !== null) await db.insert(selfRating).values(items.map((i) => ({ assessmentId: s.id, itemId: i.id, rating: self })));
      await changeAssessmentStatus(db, o.orgId, s.id, "close");
      ids.push(p.id);
    }
    return ids;
  }

  it("flags a big gap between big groups, never names anyone, and holds back groupings that could be subtracted", async () => {
    const o = await org("flags");
    // Location cuts across level so that cells of 4 appear when both are shown.
    const senior = [...(await people(o, "s", 4, 2, 4, { level: "Senior", location: "North" })), ...(await people(o, "t", 4, 2, 4, { level: "Senior", location: "South" }))];
    const junior = [...(await people(o, "j", 4, 4, 4, { level: "Junior", location: "North" })), ...(await people(o, "k", 4, 4, 4, { level: "Junior", location: "South" }))];
    const check = (await getFairness360(db, o.orgId, null))!;
    expect(check.people).toBe(16);
    expect(check.selfRated).toBe(16);
    const level = check.groupings.find((g) => g.name === "Level")!;
    expect(level.score!.map((r) => [r.group, r.people, r.value, r.rest, r.flag])).toEqual([
      ["Junior", 8, 4, 2, true],
      ["Senior", 8, 2, 4, true],
    ]);
    // Seniors rated themselves 2 higher than raters did; juniors the same.
    expect(level.selfGap!.find((r) => r.group === "Senior")).toMatchObject({ value: 2, rest: 0, flag: true });
    // Location after level would leave cells of 4 (Senior North and so on): held back.
    expect(check.groupings.find((g) => g.name === "Location")).toMatchObject({ score: null, reason: { score: "held-back" } });
    expect(check.groupings.find((g) => g.name === "Team")).toMatchObject({ score: null, reason: { score: "too-small" } });
    expect(JSON.stringify(check)).not.toMatch(/Rated [stjk]\d/);

    // One more finished 360 can't be read off by comparing before and after.
    await people(o, "x", 1, 1, 1, { level: "Senior" });
    const after = (await getFairness360(db, o.orgId, null))!;
    expect(after.groupings.find((g) => g.name === "Level")).toMatchObject({ score: null, reason: { score: "held-back" } });

    // A cohort scope uses only its members.
    const made = await createCohort(db, o.orgId, { name: "Program", personIds: [...senior, ...junior] });
    if (!made.ok) throw new Error();
    const scoped = (await getFairness360(db, o.orgId, made.id))!;
    expect(scoped.scope).toEqual({ cohortId: made.id, name: "Program" });
    expect(scoped.people).toBe(16);
    expect(scoped.groupings.find((g) => g.name === "Level")!.score).not.toBeNull();
  });

  it("shows groups of 5, not 4, and holds back the self-rating gap when 1-4 people didn't rate themselves", async () => {
    const o = await org("subset");
    await people(o, "a", 5, 3, 3, { level: "Senior" });
    await people(o, "b", 4, 3, null, { level: "Junior" });
    await people(o, "c", 1, 3, 3, { level: "Junior" });
    const check = (await getFairness360(db, o.orgId, null))!;
    const level = check.groupings.find((g) => g.name === "Level")!;
    expect(level.score!.map((r) => [r.group, r.people])).toEqual([["Junior", 5], ["Senior", 5]]);
    // Only 6 rated themselves: Junior has 1, so no comparison can show.
    expect(level).toMatchObject({ selfGap: null, reason: { selfGap: "too-small" } });

    const p = await people(o, "d", 4, 3, 3, { level: "Middle" });
    expect(p).toHaveLength(4);
    const after = (await getFairness360(db, o.orgId, null))!;
    // Middle (4) folds into Other, which can't be 4: held back as a whole by the log or too small.
    const rows = after.groupings.find((g) => g.name === "Level")!.score;
    for (const r of rows ?? []) expect(r.people).toBeGreaterThanOrEqual(5);
  });

  it("is only for the cohort's own organization", async () => {
    const a = await org("iso-a");
    const b = await org("iso-b");
    const made = await createCohort(db, a.orgId, { name: "Mine", personIds: [] });
    if (made.ok) expect(await getFairness360(db, b.orgId, made.id)).toBeNull();
  });
});
