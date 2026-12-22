/**
 * A manager's teams over time, against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI): only the manager's own teams, only
 * finished rounds, only team figures their results pages already show (the
 * floor and the subtraction rule), and nothing for other organizations.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, item, managerTeam, organization, response, team, user } from "@/db/schema";
import { createAssessment, listTemplates } from "./builder";
import { createRerun } from "./reruns";
import { getTeamImpact } from "./team-impact";
import { getTeamResults } from "./team-results";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("manager teams over time (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  let orgA = "";
  let orgB = "";
  const userIds: string[] = [];

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Team impact A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Team impact B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  async function newManager(orgId: string, teams: { name: string; tags: string[] }[]) {
    const id = crypto.randomUUID();
    await db.insert(user).values({ id, name: "", email: `ti-${id.slice(0, 8)}-${run}@teams.test`, organizationId: orgId, organizationRole: "manager" });
    userIds.push(id);
    for (const t of teams) {
      const [row] = await db.insert(team).values({ orgId, name: t.name, groupTags: t.tags }).returning();
      await db.insert(managerTeam).values({ userId: id, teamId: row.id });
    }
    return id;
  }

  async function open(id: string) {
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    return db.select().from(item).where(eq(item.assessmentId, id));
  }
  const close = (id: string) => db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, id));

  async function addResponses(assessmentId: string, items: (typeof item.$inferSelect)[], n: number, rating: number, groupTag: string | null) {
    for (let i = 0; i < n; i++) {
      const [r] = await db.insert(response).values({ assessmentId, groupTag, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values(
        items.map((it) =>
          it.type === "rating"
            ? { responseId: r.id, itemId: it.id, rating, dontKnow: false, comment: null }
            : { responseId: r.id, itemId: it.id, rating: null, dontKnow: false, comment: `Private remark ${groupTag}` },
        ),
      );
    }
  }

  let first = "";
  let second = "";
  let manager = "";

  it("shows a team's own figures round by round, and counts rounds where it wasn't shown", async () => {
    const pulse = (await listTemplates(db, orgA)).find((t) => t.name.includes("Engagement"))!;
    first = (await createAssessment(db, orgA, pulse.id, "Team pulse"))!;
    let items = await open(first);
    await addResponses(first, items, 6, 3, "Sales");
    await addResponses(first, items, 3, 2, "Ops");
    await addResponses(first, items, 10, 4, null);
    await close(first);
    const rerun = await createRerun(db, orgA, first);
    if (!rerun.ok) throw new Error(rerun.reason);
    second = rerun.id;
    items = await open(second);
    await addResponses(second, items, 6, 5, "Sales");
    await addResponses(second, items, 3, 1, "Ops");
    await addResponses(second, items, 10, 4, null);
    // Open: not in the trend yet.
    manager = await newManager(orgA, [
      { name: "Sales", tags: ["sales"] },
      { name: "Ops", tags: ["ops"] },
    ]);
    const before = await getTeamImpact(db, orgA, manager);
    expect(before.find((t) => t.name === "Sales")?.series[0].points.map((p) => p.value)).toEqual([3]);

    await close(second);
    const view = await getTeamImpact(db, orgA, manager);
    expect(view.map((t) => t.name)).toEqual(["Ops", "Sales"]);
    const [ops, sales] = view;
    expect(ops.series).toEqual([]);
    expect(ops.hidden).toBe(2);
    expect(sales.series).toHaveLength(1);
    expect(sales.series[0]).toMatchObject({ kind: "survey", title: "Team pulse", href: `/manager/results/${second}` });
    expect(sales.series[0].points.map((p) => p.value)).toEqual([3, 5]);
    expect(sales.hidden).toBe(0);

    // The same figures as the manager's results page.
    const page = await getTeamResults(db, orgA, manager, second);
    if (page.state !== "ready") throw new Error(page.state);
    const salesPage = page.teams.find((t) => t.name === "Sales");
    expect(salesPage).toMatchObject({ state: "ready", overall: 5, change: { overall: { before: 3, after: 5 } } });

    const json = JSON.stringify(view);
    for (const leak of ["Private remark", "responses", "distribution", "rated", "count"]) expect(json).not.toContain(leak);
  });

  it("shows only the manager's own teams, and nothing across organizations", async () => {
    const other = await newManager(orgA, [{ name: "Finance", tags: ["finance"] }]);
    const view = await getTeamImpact(db, orgA, other);
    expect(view.map((t) => t.name)).toEqual(["Finance"]);
    expect(view[0].series).toEqual([]);
    expect(await getTeamImpact(db, orgB, manager)).toEqual([]);
    expect(await getTeamImpact(db, orgA, crypto.randomUUID())).toEqual([]);
  });

  it("filters by period", async () => {
    const view = await getTeamImpact(db, orgA, manager, { from: new Date(Date.now() + 86_400_000) });
    expect(view.every((t) => t.series.length === 0)).toBe(true);
  });
});
