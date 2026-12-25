/**
 * The action a manager agrees with a team, against a real Postgres (skipped
 * without DATABASE_URL; always runs in CI).
 */
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, item, managerTeam, organization, response, team, teamAction, user } from "@/db/schema";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { createAssessment, listTemplates } from "./builder";
import { listPlanActions, setActionStatus } from "./plan-actions";
import { getTeamAction, openTeamActions, removeTeamAction, removeTeamActionAsPractitioner, saveTeamAction, setTeamActionStatus, validateTeamAction } from "./team-actions";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("what a manager types", () => {
  it("needs an action, and a real date if any", () => {
    expect(validateTeamAction({ title: "  Share   the rota ", dueOn: "" })).toEqual({ ok: true, title: "Share the rota", dueOn: null });
    expect(validateTeamAction({ title: "Share the rota", dueOn: "2027-02-01" })).toMatchObject({ ok: true, dueOn: "2027-02-01" });
    expect(validateTeamAction({ title: " ", dueOn: "2027-02-31" })).toMatchObject({ ok: false, fieldErrors: { title: expect.any(String), dueOn: expect.any(String) } });
    expect(validateTeamAction({ title: "x".repeat(201), dueOn: null }).ok).toBe(false);
    expect(validateTeamAction({ title: { a: 1 }, dueOn: 3 }).ok).toBe(false);
  });
});

describe.skipIf(!hasDb)("team actions (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const mine = crypto.randomUUID();
  const other = crypto.randomUUID();
  let orgA = "";
  let orgB = "";
  let survey = "";
  let sales = "";
  let ops = "";
  const action = { title: "Share the rota early", dueOn: "2027-02-01" };

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Team actions A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Team actions B" }).returning();
    for (const id of [mine, other]) await db.insert(user).values({ id, name: "", email: `${id}@actions.test`, organizationId: orgA, organizationRole: "manager" });
    [{ id: sales }, { id: ops }] = await db
      .insert(team)
      .values([
        { orgId: orgA, name: "Sales", groupTags: ["sales"] },
        { orgId: orgA, name: "Ops", groupTags: ["ops"] },
      ])
      .returning();
    await db.insert(managerTeam).values([
      { userId: mine, teamId: sales },
      { userId: mine, teamId: ops },
    ]);
    const pulse = (await listTemplates(db, orgA)).find((t) => t.name.includes("Engagement"))!;
    survey = (await createAssessment(db, orgA, pulse.id, "Pulse"))!;
    const items = (await db.select().from(item).where(eq(item.assessmentId, survey))).filter((i) => i.type === "rating");
    for (const [groupTag, n] of [["Sales", 6], ["Ops", 3], [null, 10]] as const) {
      const rows = await db.insert(response).values(Array.from({ length: n }, () => ({ assessmentId: survey, groupTag, submittedOn: "2026-12-12" }))).returning();
      await db.insert(answer).values(rows.flatMap((r) => items.map((i) => ({ responseId: r.id, itemId: i.id, rating: 4, dontKnow: false, comment: null }))));
    }
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, survey));
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await db.delete(user).where(inArray(user.id, [mine, other]));
    await client.end();
  });

  it("saves one only for a team whose results the manager can see", async () => {
    expect(await saveTeamAction(db, orgA, mine, survey, sales, action)).toBe(false); // still open
    await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, survey));
    expect(await saveTeamAction(db, orgA, mine, survey, ops, action)).toBe(false); // 3 answers
    expect(await saveTeamAction(db, orgA, other, survey, sales, action)).toBe(false); // not their team
    expect(await saveTeamAction(db, orgB, mine, survey, sales, action)).toBe(false);
    expect(await db.select().from(teamAction).where(eq(teamAction.assessmentId, survey))).toEqual([]);

    expect(await saveTeamAction(db, orgA, mine, survey, sales, action)).toBe(true);
    expect(await getTeamAction(db, orgA, mine, survey, sales)).toMatchObject({ ...action, status: "not_started" });
    expect(await getTeamAction(db, orgA, other, survey, sales)).toBeNull();
    expect(await openTeamActions(db, orgA, other)).toEqual([]);
  });

  it("shows practitioners the action with its team, and keeps its status when the wording changes", async () => {
    const [row] = await openTeamActions(db, orgA, mine);
    expect(await listPlanActions(db, orgA)).toEqual([
      expect.objectContaining({ id: row.id, title: action.title, owner: "Manager of Sales", dueOn: "2027-02-01", source: { kind: "team-action", id: survey, name: "Pulse" } }),
    ]);
    expect(await listPlanActions(db, orgB)).toEqual([]);

    expect(await setTeamActionStatus(db, orgA, other, row.id, "done")).toBe(false);
    expect(await setTeamActionStatus(db, orgB, mine, row.id, "done")).toBe(false);
    expect(await setActionStatus(db, orgB, "team-action", survey, row.id, "done")).toBe(false);
    expect(await setTeamActionStatus(db, orgA, mine, row.id, "in_progress")).toBe(true);
    await saveTeamAction(db, orgA, mine, survey, sales, { title: "Share the rota two weeks ahead", dueOn: null });
    expect(await openTeamActions(db, orgA, mine)).toEqual([expect.objectContaining({ id: row.id, title: "Share the rota two weeks ahead", dueOn: null, status: "in_progress" })]);

    expect(await setActionStatus(db, orgA, "team-action", survey, row.id, "done")).toBe(true);
    expect(await getTeamAction(db, orgA, mine, survey, sales)).toMatchObject({ status: "done", doneOn: isoDay(new Date()) });
    expect(await openTeamActions(db, orgA, mine)).toEqual([]);
  });

  it("can be removed while the survey is reopened, when it can't be edited", async () => {
    const { id } = (await getTeamAction(db, orgA, mine, survey, sales))!;
    await db.update(assessment).set({ status: "open", frozenResults: null, resultsFrozenAt: null }).where(eq(assessment.id, survey));
    expect(await saveTeamAction(db, orgA, mine, survey, sales, { title: "Changed", dueOn: null })).toBe(false);
    expect(await getTeamAction(db, orgA, mine, survey, sales)).toMatchObject({ title: "Share the rota two weeks ahead" });
    expect(await removeTeamAction(db, orgA, other, id)).toBe(false);
    expect(await removeTeamAction(db, orgB, mine, id)).toBe(false);
    expect(await removeTeamAction(db, orgA, mine, id)).toBe(true);
    await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, survey));
  });

  it("belongs to whoever manages the team, and practitioners can remove it", async () => {
    expect(await saveTeamAction(db, orgA, mine, survey, sales, action)).toBe(true);
    const { id } = (await getTeamAction(db, orgA, mine, survey, sales))!;
    await db.insert(managerTeam).values({ userId: other, teamId: sales });
    await db.delete(managerTeam).where(and(eq(managerTeam.userId, mine), eq(managerTeam.teamId, sales)));
    expect(await getTeamAction(db, orgA, mine, survey, sales)).toBeNull();
    expect(await removeTeamAction(db, orgA, mine, id)).toBe(false);
    expect(await getTeamAction(db, orgA, other, survey, sales)).toMatchObject({ id });
    expect(await removeTeamActionAsPractitioner(db, orgB, id)).toBe(false);
    expect(await removeTeamActionAsPractitioner(db, orgA, id)).toBe(true);
    expect(await listPlanActions(db, orgA)).toEqual([]);
  });

  it("needs 5 answers, and refuses a team held back by subtraction", async () => {
    const make = async (name: string, groups: [string | null, number][]) => {
      const pulse = (await listTemplates(db, orgA)).find((t) => t.name.includes("Engagement"))!;
      const id = (await createAssessment(db, orgA, pulse.id, name))!;
      const items = (await db.select().from(item).where(eq(item.assessmentId, id))).filter((i) => i.type === "rating");
      for (const [groupTag, n] of groups) {
        const rows = await db.insert(response).values(Array.from({ length: n }, () => ({ assessmentId: id, groupTag, submittedOn: "2026-12-12" }))).returning();
        await db.insert(answer).values(rows.flatMap((r) => items.map((i) => ({ responseId: r.id, itemId: i.id, rating: 4, dontKnow: false, comment: null }))));
      }
      await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, id));
      return id;
    };
    await db.insert(managerTeam).values({ userId: mine, teamId: sales });
    const five = await make("Five", [["Sales", 5], ["Ops", 4], [null, 10]]);
    expect(await saveTeamAction(db, orgA, mine, five, sales, action)).toBe(true);
    expect(await saveTeamAction(db, orgA, mine, five, ops, action)).toBe(false);
    // 6 of 9 answers: the total less this team is 3 people.
    const held = await make("Held back", [["Sales", 6], [null, 3]]);
    expect(await saveTeamAction(db, orgA, mine, held, sales, action)).toBe(false);
    // Goes with its team.
    await db.delete(team).where(eq(team.id, sales));
    expect(await db.select().from(teamAction).where(eq(teamAction.assessmentId, five))).toEqual([]);
  });
});
