/**
 * A manager's view of their own teams' results, against a real Postgres
 * (skipped without DATABASE_URL; always runs in CI). Checks the floor per
 * team, subtraction across teams and against the organization total, and
 * that nothing else reaches a manager: counts, comments, invites, other
 * teams, other managers or other organizations.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, invite, item, managerTeam, organization, response, team, user } from "@/db/schema";
import { addTranslation, getSurveyLanguages, saveTranslation } from "./translations";
import { createAssessment, listTemplates } from "./builder";
import { createRerun } from "./reruns";
import { unfreezeResults } from "./results";
import { getTalkGuide } from "./talk-guide";
import { getTeamResults, managerTeams, teamAssessments } from "./team-results";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("manager team results (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  let orgA = "";
  let orgB = "";
  const userIds: string[] = [];

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Teams A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Teams B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  async function newManager(orgId: string, teams: { name: string; tags: string[] }[]) {
    const id = crypto.randomUUID();
    await db.insert(user).values({ id, name: "", email: `m-${id.slice(0, 8)}-${run}@teams.test`, organizationId: orgId, organizationRole: "manager" });
    userIds.push(id);
    const teamIds: string[] = [];
    for (const t of teams) {
      const [row] = await db.insert(team).values({ orgId, name: `${t.name} ${crypto.randomUUID().slice(0, 4)}`, groupTags: t.tags }).returning();
      await db.insert(managerTeam).values({ userId: id, teamId: row.id });
      teamIds.push(row.id);
    }
    return { id, teamIds };
  }

  const close = (id: string) => db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, id));

  async function newAssessment(orgId = orgA) {
    const pulse = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgId, pulse.id, `Team test ${crypto.randomUUID().slice(0, 4)}`))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    return { id, items };
  }

  async function addResponses(assessmentId: string, items: (typeof item.$inferSelect)[], n: number, rating: number, groupTag: string | null, comment = "Secret note") {
    for (let i = 0; i < n; i++) {
      const [r] = await db.insert(response).values({ assessmentId, groupTag, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values(
        items.map((it) =>
          it.type === "rating"
            ? { responseId: r.id, itemId: it.id, rating, dontKnow: false, comment: null }
            : { responseId: r.id, itemId: it.id, rating: null, dontKnow: false, comment: `${comment} ${groupTag}` },
        ),
      );
    }
  }

  it("in a survey offered in several languages, a held-back comment never tips a theme over 5", async () => {
    const { id, items } = await newAssessment();
    await addTranslation(db, orgA, id, "fr");
    const rows = (await getSurveyLanguages(db, orgA, id))!.translations[0].rows;
    // Offered before it opened: a ready translation is all that matters here.
    expect(await saveTranslation(db, orgA, id, "fr", Object.fromEntries(rows.map((r) => [r.key, "Phrase"])), true)).toEqual({ ok: true });
    await addResponses(id, items, 4, 4, "Sales", "Our workload is far too heavy and we need more time in");
    await addResponses(id, items, 1, 4, "Sales", "La workload est trop lourde pour nous et pour les gens de");
    await addResponses(id, items, 5, 4, "Ops", "We like the people and the work in");
    const m = await newManager(orgA, [{ name: "Sales", tags: ["sales"] }]);
    await close(id);
    const view = await getTeamResults(db, orgA, m.id, id);
    if (view.state !== "ready") throw new Error(view.state);
    expect(view.teams[0]).toMatchObject({ state: "ready", themes: [] });
  });

  it("shows a team of 5 or more, hides a smaller one, and gives no counts, comments or invites", async () => {
    const { id, items } = await newAssessment();
    await db.insert(invite).values({ assessmentId: id, email: `secret-${run}@invite.test`, tokenHash: `h-${run}` });
    await addResponses(id, items, 6, 4, "Sales", "Our workload is far too heavy, said");
    await addResponses(id, items, 3, 2, "Ops");
    await addResponses(id, items, 10, 3, null);
    const m = await newManager(orgA, [
      { name: "Sales", tags: ["sales"] },
      { name: "Ops", tags: ["OPS"] },
    ]);
    // Nothing while the survey is open, and it isn't listed.
    expect(await getTeamResults(db, orgA, m.id, id)).toMatchObject({ state: "not-enough" });
    expect((await teamAssessments(db, orgA, m.id)).map((a) => a.id)).not.toContain(id);
    await close(id);
    expect((await teamAssessments(db, orgA, m.id)).map((a) => a.id)).toContain(id);

    const view = await getTeamResults(db, orgA, m.id, id);
    if (view.state !== "ready") throw new Error(view.state);
    const [ops, sales] = view.teams;
    expect(ops).toMatchObject({ state: "not-enough" });
    expect(sales).toMatchObject({ state: "ready", overall: 4 });
    if (sales.state !== "ready") throw new Error("hidden");
    expect(sales.themes).toEqual(["Workload and time"]);

    const json = JSON.stringify(view);
    for (const leak of ["Secret", "said", "secret-", "invite.test", "responses", "count", "distribution", "rated"]) expect(json).not.toContain(leak);
    expect(json).not.toContain('"mean":2');
  });

  it("hides teams when subtracting them from the organization total would leave 1 to 4 people", async () => {
    const { id, items } = await newAssessment();
    await addResponses(id, items, 6, 4, "North");
    await addResponses(id, items, 6, 2, "South");
    await addResponses(id, items, 3, 1, null);
    await close(id);
    const m = await newManager(orgA, [
      { name: "North", tags: ["north"] },
      { name: "South", tags: ["south"] },
    ]);
    const view = await getTeamResults(db, orgA, m.id, id);
    if (view.state !== "ready") throw new Error(view.state);
    expect(view.teams.filter((t) => t.state === "ready")).toHaveLength(1);
  });

  it("gives a talk guide only for the manager's own team of 5 or more in a finished survey", async () => {
    const { id, items } = await newAssessment();
    await addResponses(id, items, 5, 4, "Guide five", "Our workload is far too heavy, said");
    await addResponses(id, items, 4, 2, "Guide four", "Our workload is far too heavy, said");
    await addResponses(id, items, 10, 3, null);
    const m = await newManager(orgA, [
      { name: "Five", tags: ["guide five"] },
      { name: "Four", tags: ["guide four"] },
    ]);
    const other = await newManager(orgA, [{ name: "Rest", tags: ["guide rest"] }]);
    const [five, four] = m.teamIds;
    const guide = (user: string, team: string, org = orgA) => getTalkGuide(db, org, user, id, team);
    expect(await guide(m.id, five)).toBeNull(); // still open
    await close(id);
    const shown = await guide(m.id, five);
    expect(shown?.guide.ask[1]).toContain("workload and time");
    for (const leak of ["Secret", "said", "far too heavy"]) expect(JSON.stringify(shown)).not.toContain(leak);
    expect(await guide(m.id, four)).toBeNull();
    expect(await guide(m.id, other.teamIds[0])).toBeNull();
    expect(await guide(other.id, five)).toBeNull();
    expect(await guide(m.id, five, orgB)).toBeNull();
  });

  it("gives no talk guide for a team held back by subtraction, or for a theme 4 people raised", async () => {
    const { id, items } = await newAssessment();
    await addResponses(id, items, 6, 4, "Up");
    await addResponses(id, items, 6, 2, "Down");
    await addResponses(id, items, 3, 1, null);
    await close(id);
    const m = await newManager(orgA, [
      { name: "Up", tags: ["up"] },
      { name: "Down", tags: ["down"] },
    ]);
    const guides = await Promise.all(m.teamIds.map((t) => getTalkGuide(db, orgA, m.id, id, t)));
    expect(guides.filter(Boolean)).toHaveLength(1);

    const second = await newAssessment();
    await addResponses(second.id, second.items, 4, 4, "Themed", "Our workload is far too heavy, said");
    await addResponses(second.id, second.items, 6, 4, "Themed", "Zzz");
    await close(second.id);
    const n = await newManager(orgA, [{ name: "Themed", tags: ["themed"] }]);
    const themed = await getTalkGuide(db, orgA, n.id, second.id, n.teamIds[0]);
    expect(themed).not.toBeNull();
    expect(JSON.stringify(themed)).not.toContain("workload");
  });

  it("hides a team that a second team contains plus 1 to 4 others", async () => {
    const { id, items } = await newAssessment();
    await addResponses(id, items, 3, 4, "East 1");
    await addResponses(id, items, 3, 4, "East 2");
    await addResponses(id, items, 3, 1, "East 3");
    await addResponses(id, items, 10, 3, null);
    await close(id);
    const m = await newManager(orgA, [
      { name: "East core", tags: ["east 1", "east 2"] },
      { name: "East all", tags: ["east 1", "east 2", "east 3"] },
    ]);
    const view = await getTeamResults(db, orgA, m.id, id);
    if (view.state !== "ready") throw new Error(view.state);
    expect(view.teams.map((t) => [t.name.split(" ").slice(0, 2).join(" "), t.state])).toEqual([
      ["East all", "not-enough"],
      ["East core", "ready"],
    ]);
  });

  it("gives nothing while the assessment as a whole is under 5, and shows change since the earlier round", async () => {
    const { id, items } = await newAssessment();
    await addResponses(id, items, 4, 4, "West");
    const m = await newManager(orgA, [{ name: "West", tags: ["West"] }]);
    expect(await getTeamResults(db, orgA, m.id, id)).toMatchObject({ state: "not-enough" });

    await addResponses(id, items, 1, 4, "West");
    await addResponses(id, items, 5, 2, null);
    await close(id);
    const rerun = await createRerun(db, orgA, id);
    if (!rerun.ok) throw new Error(rerun.reason);
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, rerun.id));
    const newItems = await db.select().from(item).where(eq(item.assessmentId, rerun.id));
    await addResponses(rerun.id, newItems, 5, 5, "west");
    await addResponses(rerun.id, newItems, 5, 2, null);
    await close(rerun.id);
    const view = await getTeamResults(db, orgA, m.id, rerun.id);
    if (view.state !== "ready" || view.teams[0].state !== "ready") throw new Error("not shown");
    expect(view.teams[0].overall).toBe(5);
    expect(view.teams[0].change?.overall).toMatchObject({ before: 4, after: 5 });
  });

  it("works a team out from only the responses in the frozen overall figures", async () => {
    const { id, items } = await newAssessment();
    const m = await newManager(orgA, [{ name: "Sales", tags: ["sales"] }]);
    await addResponses(id, items, 5, 4, "Sales");
    await addResponses(id, items, 5, 4, null);
    // The practitioner looks while it is open: these figures are shown.
    const { getResults } = await import("./results");
    expect(await getResults(db, orgA, id)).toMatchObject({ state: "ready", responses: 10 });
    // One late Sales response with a very different rating, then the close.
    await addResponses(id, items, 1, 1, "Sales");
    await close(id);
    expect(await getResults(db, orgA, id)).toMatchObject({ responses: 10, behind: 1 });
    const view = await getTeamResults(db, orgA, m.id, id);
    if (view.state !== "ready") throw new Error("expected ready");
    const sales = view.teams.find((t) => t.teamId === m.teamIds[0]);
    // The late answer is in neither, so comparing them gives nothing away.
    expect(sales).toMatchObject({ state: "ready", overall: 4 });
  });

  it("lists finished assessments that show one of the manager's teams, and nothing for other managers or organizations", async () => {
    const { id, items } = await newAssessment();
    await addResponses(id, items, 5, 4, "Legal");
    await addResponses(id, items, 5, 3, null);
    await close(id);
    const mine = await newManager(orgA, [{ name: "Legal", tags: ["legal"] }]);
    const none = await newManager(orgA, []);
    const other = await newManager(orgB, [{ name: "Legal", tags: ["legal"] }]);

    expect((await teamAssessments(db, orgA, mine.id)).map((a) => a.id)).toContain(id);
    expect(await teamAssessments(db, orgA, none.id)).toEqual([]);
    expect(await teamAssessments(db, orgB, other.id)).toEqual([]);
    expect(await managerTeams(db, orgA, other.id)).toEqual([]);

    // Another organization's manager gets nothing for this assessment, even with a matching tag.
    expect(await getTeamResults(db, orgB, other.id, id)).toEqual({ state: "not-found" });
    // A manager with no teams sees no team figures.
    const empty = await getTeamResults(db, orgA, none.id, id);
    expect(empty).toMatchObject({ state: "ready", teams: [] });
  });

  it("doesn't list a finished survey where none of the manager's teams can be shown", async () => {
    const { id, items } = await newAssessment();
    await addResponses(id, items, 3, 4, "Audit");
    await addResponses(id, items, 10, 3, null);
    await close(id);
    const m = await newManager(orgA, [{ name: "Audit", tags: ["audit"] }]);
    expect((await teamAssessments(db, orgA, m.id)).map((a) => a.id)).not.toContain(id);
  });

  it("checks every team in the organization, so two managers comparing views learn nothing more", async () => {
    const { orgId } = { orgId: (await db.insert(organization).values({ name: "Teams C" }).returning())[0].id };
    try {
      const { id, items } = await newAssessment(orgId);
      for (const tag of ["a1", "a2", "b1", "b2"]) await addResponses(id, items, 3, 4, tag);
      await addResponses(id, items, 3, 1, null);
      await close(id);
      const one = await newManager(orgId, [{ name: "T1", tags: ["a1", "a2"] }]);
      const two = await newManager(orgId, [{ name: "T2", tags: ["b1", "b2"] }]);
      const shown = async (m: string) => {
        const v = await getTeamResults(db, orgId, m, id);
        if (v.state !== "ready") throw new Error(v.state);
        return v.teams.filter((t) => t.state === "ready").length;
      };
      // 15 in all: showing both teams of 6 would leave the 3 others exposed, so only one shows.
      expect((await shown(one.id)) + (await shown(two.id))).toBe(1);
    } finally {
      await db.delete(organization).where(eq(organization.id, orgId));
    }
  });

  it("keeps a finished survey's team figures when a team's groups change later", async () => {
    const { id, items } = await newAssessment();
    await addResponses(id, items, 3, 5, "Fin A1");
    await addResponses(id, items, 3, 5, "Fin A2");
    await addResponses(id, items, 3, 1, "Fin B");
    await addResponses(id, items, 10, 3, null);
    await close(id);
    const m = await newManager(orgA, [{ name: "Finance", tags: ["fin a1", "fin a2", "fin b"] }]);
    const first = await getTeamResults(db, orgA, m.id, id);
    if (first.state !== "ready" || first.teams[0].state !== "ready") throw new Error("not shown");
    expect(first.teams[0].overall).toBe(3.67);
    // Narrowing the team to the A groups must not reveal group B by difference.
    await db.update(team).set({ groupTags: ["fin a1", "fin a2"] }).where(eq(team.id, m.teamIds[0]));
    expect(await getTeamResults(db, orgA, m.id, id)).toEqual(first);
  });

  it("shows a theme only when at least 5 people in the team raised it, however many comments", async () => {
    const { id, items } = await newAssessment();
    await addResponses(id, items, 4, 4, "Care", "The workload is too heavy");
    await addResponses(id, items, 2, 4, "Care", "All good here");
    await addResponses(id, items, 4, 4, "Desk", "The workload is too heavy");
    await addResponses(id, items, 1, 4, "Desk", "All good here");
    await addResponses(id, items, 10, 3, null);
    await close(id);
    const m = await newManager(orgA, [
      { name: "Care", tags: ["care"] },
      { name: "Desk", tags: ["desk"] },
    ]);
    const view = await getTeamResults(db, orgA, m.id, id);
    if (view.state !== "ready") throw new Error(view.state);
    // Each person answers several comment questions, but only 4 people per team raised workload.
    for (const t of view.teams) expect(t).toMatchObject({ state: "ready", themes: [] });
    expect(items.filter((i) => i.type !== "rating").length).toBeGreaterThan(1);
  });

  it("shows no change when the earlier round's team was under 5", async () => {
    const { id, items } = await newAssessment();
    await addResponses(id, items, 4, 4, "Lab");
    await addResponses(id, items, 10, 3, null);
    await close(id);
    const rerun = await createRerun(db, orgA, id);
    if (!rerun.ok) throw new Error(rerun.reason);
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, rerun.id));
    const newItems = await db.select().from(item).where(eq(item.assessmentId, rerun.id));
    await addResponses(rerun.id, newItems, 5, 5, "Lab");
    await addResponses(rerun.id, newItems, 10, 3, null);
    await close(rerun.id);
    const m = await newManager(orgA, [{ name: "Lab", tags: ["lab"] }]);
    const view = await getTeamResults(db, orgA, m.id, rerun.id);
    if (view.state !== "ready") throw new Error(view.state);
    expect(view.teams[0]).toMatchObject({ state: "ready", overall: 5, change: null });
  });

  it("shows figures once a close date passes, and works them out again after a reopen", async () => {
    const { id, items } = await newAssessment();
    await addResponses(id, items, 5, 4, "Yard");
    await addResponses(id, items, 10, 3, null);
    const m = await newManager(orgA, [{ name: "Yard", tags: ["yard"] }]);
    await db.update(assessment).set({ closeAt: new Date(Date.now() + 86_400_000) }).where(eq(assessment.id, id));
    expect(await getTeamResults(db, orgA, m.id, id)).toMatchObject({ state: "not-enough" });
    await db.update(assessment).set({ closeAt: new Date(Date.now() - 1000) }).where(eq(assessment.id, id));
    expect(await getTeamResults(db, orgA, m.id, id)).toMatchObject({ state: "ready", teams: [{ state: "ready", overall: 4 }] });
    expect((await teamAssessments(db, orgA, m.id)).map((a) => a.id)).toContain(id);

    // Reopening keeps the stored figures; closing again with 5 more answers works them out afresh.
    await db.update(assessment).set({ closeAt: null }).where(eq(assessment.id, id));
    await unfreezeResults(db, id);
    const [kept] = await db.select({ t: assessment.frozenTeamResults }).from(assessment).where(eq(assessment.id, id));
    expect(kept.t).not.toBeNull();
    await addResponses(id, items, 5, 2, "Yard");
    await close(id);
    expect(await getTeamResults(db, orgA, m.id, id)).toMatchObject({ state: "ready", teams: [{ state: "ready", overall: 3 }] });
  });

  it("keeps a team's old figures when a reopened survey closes with only 1 to 4 more of its answers", async () => {
    const { id, items } = await newAssessment();
    await addResponses(id, items, 6, 4, "Dock");
    await addResponses(id, items, 10, 3, null);
    await close(id);
    const m = await newManager(orgA, [{ name: "Dock", tags: ["dock"] }]);
    expect(await getTeamResults(db, orgA, m.id, id)).toMatchObject({ teams: [{ state: "ready", overall: 4 }] });

    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    await unfreezeResults(db, id);
    await addResponses(id, items, 1, 1, "Dock");
    await close(id);
    expect(await getTeamResults(db, orgA, m.id, id)).toMatchObject({ teams: [{ state: "ready", overall: 4 }] });

    // Four more after that makes 5 since the figures were last worked out, so they move.
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    await unfreezeResults(db, id);
    await addResponses(id, items, 4, 1, "Dock");
    await close(id);
    const view = await getTeamResults(db, orgA, m.id, id);
    if (view.state !== "ready" || view.teams[0].state !== "ready") throw new Error("not ready");
    expect(view.teams[0].overall).toBeLessThan(4);
  });

  it("keeps a team's groups and figures when its groups are narrowed between a reopen and a close", async () => {
    const { id, items } = await newAssessment();
    await addResponses(id, items, 5, 4, "north");
    await addResponses(id, items, 5, 2, "south");
    await addResponses(id, items, 10, 3, null);
    await close(id);
    const m = await newManager(orgA, [{ name: "Field", tags: ["north", "south"] }]);
    expect(await getTeamResults(db, orgA, m.id, id)).toMatchObject({ teams: [{ state: "ready", overall: 3 }] });

    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    await unfreezeResults(db, id);
    const [field] = await db.select({ id: managerTeam.teamId }).from(managerTeam).where(eq(managerTeam.userId, m.id));
    await db.update(team).set({ groupTags: ["north"] }).where(eq(team.id, field.id));
    await addResponses(id, items, 1, 4, "north");
    await close(id);
    expect(await getTeamResults(db, orgA, m.id, id)).toMatchObject({ teams: [{ state: "ready", overall: 3 }] });
  });
});
