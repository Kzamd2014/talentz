/**
 * Talent pools: pools and their people can be added, edited and removed;
 * figures come from readiness and open development plans; organizations are
 * kept apart; removing a person takes them out of every pool; pseudonymous
 * codes; and nothing reads survey answers, 360 answers or talent review
 * placements. Database tests skip without DATABASE_URL.
 */
import { readdirSync, readFileSync } from "node:fs";
import { eq, getTableColumns, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { devAction, devGoal, devPlan, organization, talentPool, talentPoolMember, team, user } from "@/db/schema";
import { createOrganizationForUser } from "./organizations";
import { addPerson, exportPerson, removePerson } from "./people";
import { addSuccessor, createRole } from "./succession";
import { addMember, createPool, deletePool, getPool, listPools, poolCandidates, removeMember, updateMember, updatePool } from "./talent-pools";

const hasDb = Boolean(process.env.DATABASE_URL);
const NOW = new Date("2026-12-25T12:00:00Z");

describe("talent pool code", () => {
  it("never reads survey answers, 360 answers or talent review placements, and has no flight-risk fields", () => {
    const src = readFileSync("src/lib/data/talent-pools.ts", "utf8");
    expect(src).not.toMatch(/\b(answer|response|invite|selfRating|get360Results|getResults|talentPlacement|talentReview)\b/);
    const columns = [...Object.keys(getTableColumns(talentPool)), ...Object.keys(getTableColumns(talentPoolMember))];
    expect(columns.filter((c) => /flight|regret|risk|loss/i.test(c))).toEqual([]);
  });

  it("is not used by any manager, person, leader or API page", () => {
    for (const dir of ["src/app/manager", "src/app/p", "src/app/api", "src/lib/api"]) {
      for (const file of readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f))) {
        expect(readFileSync(`${dir}/${file}`, "utf8"), `${dir}/${file}`).not.toMatch(/talent-pools|talentPool/);
      }
    }
  });
});

describe.skipIf(!hasDb)("talent pools (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@pools.test`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  async function setUp(tag: string) {
    const owner = crypto.randomUUID();
    await db.insert(user).values({ id: owner, name: "", email: mail(tag) });
    userIds.push(owner);
    const orgId = await createOrganizationForUser(db, owner, `Org ${tag}`);
    orgIds.push(orgId);
    const [sales] = await db.insert(team).values({ orgId, name: "Sales" }).returning();
    const add = async (name: string) => {
      const p = await addPerson(db, orgId, { name, email: mail(`${name}-${tag}`), jobTitle: "Account lead", teamId: sales.id });
      if (!p.ok) throw new Error(p.reason);
      return p.id;
    };
    const pool = await createPool(db, orgId, { name: " Future  leads ", purpose: " Runs a team ", readyAim: 2 });
    if (!pool.ok) throw new Error(pool.reason);
    return { orgId, pool: pool.id, ana: await add("Ana"), ben: await add("Ben"), cy: await add("Cy") };
  }

  it("adds, edits and removes pools and people, in one organization only", async () => {
    const o = await setUp("crud");
    const other = await setUp("crud-other");
    for (const [input, reason] of [
      [{ name: " ", purpose: "", readyAim: 1 }, "name"],
      [{ name: "x", purpose: "x".repeat(501), readyAim: 1 }, "purpose"],
      [{ name: "x", purpose: "", readyAim: 0 }, "aim"],
      [{ name: "x", purpose: "", readyAim: 1.5 }, "aim"],
      [{ name: "x", purpose: "", readyAim: 100 }, "aim"],
    ] as const) {
      expect(await createPool(db, o.orgId, input)).toEqual({ ok: false, reason });
    }

    expect(await addMember(db, o.orgId, o.pool, o.ana, { readiness: "ready_now", note: " Led the launch " })).toBe("ok");
    expect(await addMember(db, o.orgId, o.pool, o.ana, { readiness: "ready_now", note: "" })).toBe("duplicate");
    expect(await addMember(db, o.orgId, o.pool, o.ben, { readiness: "ready_now", note: "x".repeat(501) })).toBe("note");
    expect(await addMember(db, o.orgId, o.pool, o.ben, { readiness: "three_plus_years", note: "" })).toBe("ok");
    expect((await poolCandidates(db, o.orgId, o.pool)).map((p) => p.label)).toEqual(["Cy"]);
    const pool = await getPool(db, o.orgId, o.pool);
    expect(pool).toMatchObject({ name: "Future leads", purpose: "Runs a team", readyAim: 2, counts: { people: 2, ready_now: 1, one_to_two_years: 0, three_plus_years: 1 } });
    expect(pool?.members.map((m) => [m.person, m.readiness, m.note])).toEqual([["Ana", "ready_now", "Led the launch"], ["Ben", "three_plus_years", ""]]);
    const [ana, ben] = pool!.members;

    // Another organization can't read or change any of it, or put its people in.
    expect(await getPool(db, other.orgId, o.pool)).toBeNull();
    expect((await listPools(db, other.orgId)).map((p) => p.id)).toEqual([other.pool]);
    expect(await updatePool(db, other.orgId, o.pool, { name: "X", purpose: "", readyAim: 1 })).toEqual({ ok: false, reason: "not-found" });
    expect(await addMember(db, other.orgId, o.pool, other.cy, { readiness: "ready_now", note: "" })).toBe("not-found");
    expect(await addMember(db, o.orgId, o.pool, other.cy, { readiness: "ready_now", note: "" })).toBe("not-found");
    expect(await updateMember(db, other.orgId, ana.id, { readiness: "three_plus_years", note: "" })).toBe("not-found");
    expect(await removeMember(db, other.orgId, ana.id)).toBeNull();
    expect(await deletePool(db, other.orgId, o.pool)).toBe(false);

    expect(await updateMember(db, o.orgId, ben.id, { readiness: "ready_now", note: "Back from leave" })).toBe("ok");
    expect(await updatePool(db, o.orgId, o.pool, { name: "Leads", purpose: "", readyAim: 1 })).toEqual({ ok: true, id: o.pool });
    expect(await listPools(db, o.orgId)).toMatchObject([{ name: "Leads", readyAim: 1, counts: { people: 2, ready_now: 2 } }]);
    expect(await removeMember(db, o.orgId, ana.id)).toBe(o.pool);
    expect(await removeMember(db, o.orgId, ana.id)).toBeNull();
    expect(await deletePool(db, o.orgId, o.pool)).toBe(true);
    expect(await listPools(db, o.orgId)).toEqual([]);
  });

  it("adds up actions from open development plans only, soonest first", async () => {
    const o = await setUp("dev");
    await addMember(db, o.orgId, o.pool, o.ana, { readiness: "ready_now", note: "" });
    await addMember(db, o.orgId, o.pool, o.ben, { readiness: "ready_now", note: "" });
    await addMember(db, o.orgId, o.pool, o.cy, { readiness: "ready_now", note: "" });
    const plan = async (personId: string, title: string, status: "open" | "closed", actions: { text: string; dueOn: string | null; status: "not_started" | "done" }[]) => {
      const [p] = await db.insert(devPlan).values({ orgId: o.orgId, personId, title, status }).returning();
      const [g] = await db.insert(devGoal).values({ planId: p.id, competency: "Leading", currentLevel: 2, targetLevel: 3 }).returning();
      if (actions.length) await db.insert(devAction).values(actions.map((a, position) => ({ goalId: g.id, kind: "learning" as const, position, ...a })));
    };
    await plan(o.ana, "First plan", "open", [
      { text: "No date", dueOn: null, status: "not_started" },
      { text: "Later", dueOn: "2027-02-01", status: "not_started" },
      { text: "Finished", dueOn: "2026-11-01", status: "done" },
    ]);
    await plan(o.ana, "Second plan", "open", [{ text: "Late", dueOn: "2026-12-01", status: "not_started" }]);
    await plan(o.ben, "Old plan", "closed", [{ text: "Hidden", dueOn: null, status: "not_started" }]);
    await plan(o.cy, "Empty plan", "open", []);

    const pool = await getPool(db, o.orgId, o.pool, NOW);
    const [ana, ben, cy] = pool!.members;
    expect(ana.plans.map((p) => p.title)).toEqual(["First plan", "Second plan"]);
    expect(ana.actions).toEqual({ total: 4, done: 1, overdue: 1 });
    expect(ana.next.map((a) => [a.text, a.overdue])).toEqual([["Late", true], ["Later", false], ["No date", false]]);
    expect(ben).toMatchObject({ plans: [], next: [], actions: { total: 0 } });
    expect(cy).toMatchObject({ plans: [{ title: "Empty plan" }], next: [], actions: { total: 0 } });
    expect(pool).toMatchObject({ withoutPlan: 1, actions: { total: 4, done: 1, overdue: 1 } });
    expect(await listPools(db, o.orgId, NOW)).toMatchObject([{ withoutPlan: 1, actions: { total: 4, done: 1, overdue: 1 } }]);
  });

  it("shows other pools and key roles, and takes a removed person out of every pool", async () => {
    const o = await setUp("links");
    const second = await createPool(db, o.orgId, { name: "Second", purpose: "", readyAim: 1 });
    const role = await createRole(db, o.orgId, { title: "Sales lead", teamId: null, holderPersonId: null });
    if (!second.ok || !role.ok) throw new Error();
    await addMember(db, o.orgId, o.pool, o.ana, { readiness: "ready_now", note: "Note for Ana" });
    await addMember(db, o.orgId, second.id, o.ana, { readiness: "one_to_two_years", note: "" });
    await addSuccessor(db, o.orgId, role.id, o.ana, { readiness: "three_plus_years", note: "Private succession note" });
    const pool = await getPool(db, o.orgId, o.pool);
    expect(pool?.members[0]).toMatchObject({
      otherPools: [{ id: second.id, name: "Second" }],
      successorFor: [{ id: role.id, title: "Sales lead", readiness: "three_plus_years" }],
    });
    expect(JSON.stringify(pool)).not.toContain("Private succession note");
    expect((await exportPerson(db, o.orgId, o.ana))?.talentPools).toEqual([
      { pool: "Future leads", readiness: "Ready now", note: "Note for Ana" },
      { pool: "Second", readiness: "Ready in 1-2 years", note: "" },
    ]);
    await removePerson(db, o.orgId, o.ana);
    expect((await listPools(db, o.orgId)).map((p) => p.counts.people)).toEqual([0, 0]);
    expect(await db.select().from(talentPoolMember).where(eq(talentPoolMember.personId, o.ana))).toEqual([]);
  });

  it("shows codes, not names, in pseudonymous mode", async () => {
    const o = await setUp("codes");
    await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, o.orgId));
    await addMember(db, o.orgId, o.pool, o.ana, { readiness: "ready_now", note: "" });
    const text = JSON.stringify([await getPool(db, o.orgId, o.pool), await listPools(db, o.orgId), await poolCandidates(db, o.orgId, o.pool)]);
    expect(text).not.toMatch(/"Ana"|"Ben"|"Cy"|Account lead/);
    expect(text).toMatch(/"P-\d+"/);
  });
});
