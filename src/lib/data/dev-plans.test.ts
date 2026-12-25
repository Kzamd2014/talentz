/**
 * Development plans against a real Postgres (skipped without DATABASE_URL;
 * always runs in CI): org scoping, closing and reopening, deletion with the
 * person and by the retention cleanup, the data download, and that plans
 * never read survey data.
 */
import { readFileSync } from "node:fs";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { devAction, devGoal, devPlan, organization } from "@/db/schema";
import {
  addAction,
  addGoal,
  createPlan,
  deleteAction,
  deleteGoal,
  deletePlan,
  getPlan,
  listCompetencySets,
  listPlans,
  listPlansForPerson,
  setPlanStatus,
  updateAction,
  updateGoal,
  updatePlan,
  createPlanWithGoals,
} from "./dev-plans";
import { addPerson, createTeam, exportPerson, removePerson } from "./people";
import { cleanUpOrganization, saveRetentionSettings } from "./retention";

describe("development plans never read survey data", () => {
  it("imports no survey tables", () => {
    for (const file of ["src/lib/data/dev-plans.ts", "src/lib/data/plan-page.ts", "src/lib/data/check-ins.ts", "src/lib/data/check-in-reminders.ts", "src/lib/data/suggestions.ts", "src/lib/data/manager-plans.ts"]) {
      const src = readFileSync(file, "utf8");
      const m = /import \{([^}]*)\} from "@\/db\/schema"/.exec(src);
      const tables = (m?.[1] ?? "").split(",").map((s) => s.replace(/^type\s+/, "").trim());
      expect(tables.filter((t) => ["invite", "response", "answer", "draftAnswer", "assessment", "item", "aiThemes", "competency"].includes(t)), file).toEqual([]);
      // Suggestions may load the organization's AI client, and nothing else from ai.ts.
      const rest = src.replace('import { aiClient } from "./ai";', "");
      expect(rest, file).not.toMatch(/from "\.\/(results|survey|invites|readiness|reruns|ai)"/);
      // Nor in raw SQL.
      expect(src, file).not.toMatch(/"(response|answer|invite|draft_answer|assessment|item|ai_themes)"/);
    }
    const pages = [
      "src/app/dashboard/plans/actions.ts",
      "src/app/dashboard/plans/page.tsx",
      "src/app/dashboard/plans/[planId]/page.tsx",
      "src/app/dashboard/plans/plan-forms.tsx",
      "src/app/p/[token]/page.tsx",
      "src/app/p/[token]/actions.ts",
      "src/app/p/[token]/plan-page-forms.tsx",
      "src/components/plans/goal-progress.tsx",
      "src/app/manager/plans/actions.ts",
      "src/app/manager/plans/[planId]/page.tsx",
      "src/app/manager/plans/[planId]/manager-plan-forms.tsx",
    ];
    for (const file of pages) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/@\/lib\/data\/(results|survey|invites|readiness|reruns|ai|assessments)"|@\/db\/schema"/);
    }
  });
});

const hasDb = Boolean(process.env.DATABASE_URL);
const goal = { competency: "Coaching", currentLevel: 2, targetLevel: 4, why: "Leads a new team." };
const action = { text: "Shadow a senior lead", kind: "with_others" as const, dueOn: "2027-02-01", status: "not_started" as const };

describe.skipIf(!hasDb)("development plans (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  let kim = "";
  let other = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Plans A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Plans B" }).returning();
    const sales = await createTeam(db, orgA, { name: "Sales", groupTags: [] });
    if (!sales.ok) throw new Error("team");
    const a = await addPerson(db, orgA, { name: "Kim Lee", email: "kim@plans-a.test", jobTitle: "Team lead", teamId: sales.id });
    const b = await addPerson(db, orgB, { name: "Bo Park", email: "bo@plans-b.test", jobTitle: null, teamId: null });
    if (!a.ok || !b.ok) throw new Error("people");
    kim = a.id;
    other = b.id;
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  it("offers the bundled competency sets", async () => {
    const sets = await listCompetencySets(db, orgA);
    expect(sets.length).toBeGreaterThan(0);
    expect(sets.every((s) => s.competencies.length > 0)).toBe(true);
  });

  it("builds a plan, closes it (no changes while closed) and reopens it", async () => {
    expect(await createPlan(db, orgA, other, { title: "Not mine", reviewOn: null })).toBeNull();
    const id = (await createPlan(db, orgA, kim, { title: "Growth plan", reviewOn: "2027-03-31" }))!;
    expect(await addGoal(db, orgA, id, goal)).toEqual({ ok: true });
    expect(await addGoal(db, orgA, id, { ...goal, competency: "Negotiation", currentLevel: 3, targetLevel: 3, why: "" })).toEqual({ ok: true });
    let plan = (await getPlan(db, orgA, id))!;
    expect(plan.person).toEqual({
      id: kim,
      name: "Kim Lee",
      email: "kim@plans-a.test",
      code: expect.stringMatching(/^P-\d{4}$/),
      pseudonymous: false,
      jobTitle: "Team lead",
      team: "Sales",
    });
    expect(plan.goals.map((g) => g.competency)).toEqual(["Coaching", "Negotiation"]);
    const [g1, g2] = plan.goals;
    expect(await addAction(db, orgA, g1.id, action)).toEqual({ ok: true });
    plan = (await getPlan(db, orgA, id))!;
    const a1 = plan.goals[0].actions[0];
    expect(a1).toMatchObject({ text: "Shadow a senior lead", kind: "with_others", dueOn: "2027-02-01", status: "not_started" });
    expect(await updateAction(db, orgA, a1.id, { ...action, status: "done" })).toEqual({ ok: true });
    expect(await updateGoal(db, orgA, g1.id, { ...goal, currentLevel: 3 })).toEqual({ ok: true });
    expect(await updatePlan(db, orgA, id, { title: "Growth plan 2027", reviewOn: null })).toEqual({ ok: true });
    plan = (await getPlan(db, orgA, id))!;
    expect(plan).toMatchObject({ title: "Growth plan 2027", reviewOn: null, status: "open" });
    expect(plan.goals[0]).toMatchObject({ currentLevel: 3, actions: [{ status: "done" }] });

    expect(await setPlanStatus(db, orgA, id, "close", new Date("2027-01-01T00:00:00Z"))).toBe("ok");
    expect(await setPlanStatus(db, orgA, id, "close")).toBe("not-allowed");
    const closed = { ok: false, reason: "closed" };
    expect(await updatePlan(db, orgA, id, { title: "x", reviewOn: null })).toEqual(closed);
    expect(await addGoal(db, orgA, id, goal)).toEqual(closed);
    expect(await updateGoal(db, orgA, g1.id, goal)).toEqual(closed);
    expect(await deleteGoal(db, orgA, g2.id)).toEqual(closed);
    expect(await addAction(db, orgA, g1.id, action)).toEqual(closed);
    expect(await updateAction(db, orgA, a1.id, action)).toEqual(closed);
    expect(await deleteAction(db, orgA, a1.id)).toEqual(closed);
    expect((await getPlan(db, orgA, id))!.closedAt).toEqual(new Date("2027-01-01T00:00:00Z"));

    expect(await setPlanStatus(db, orgA, id, "reopen")).toBe("ok");
    expect((await getPlan(db, orgA, id))!).toMatchObject({ status: "open", closedAt: null });
    expect(await deleteAction(db, orgA, a1.id)).toEqual({ ok: true });
    expect(await deleteGoal(db, orgA, g2.id)).toEqual({ ok: true });
    expect((await getPlan(db, orgA, id))!.goals.map((g) => [g.competency, g.actions.length])).toEqual([["Coaching", 0]]);
    expect(await listPlansForPerson(db, orgA, kim)).toEqual([expect.objectContaining({ id, title: "Growth plan 2027", goals: 1 })]);
    expect((await listPlans(db, orgA)).map((p) => [p.personName, p.title])).toEqual([["Kim Lee", "Growth plan 2027"]]);
  });

  it("starts a plan with its goals in one go, only for someone in the organization", async () => {
    const goals = [goal, { ...goal, competency: "Budgets", currentLevel: 1 }];
    expect(await createPlanWithGoals(db, orgA, other, { title: "Not mine", reviewOn: null }, goals)).toBeNull();
    const id = (await createPlanWithGoals(db, orgA, kim, { title: "Towards manager", reviewOn: null }, goals))!;
    expect((await getPlan(db, orgA, id))?.goals).toMatchObject([goal, { competency: "Budgets", currentLevel: 1, targetLevel: 4 }]);
    // A goal the database refuses leaves no half-made plan behind.
    const before = (await listPlansForPerson(db, orgA, kim)).length;
    await expect(createPlanWithGoals(db, orgA, kim, { title: "Broken", reviewOn: null }, [{ ...goal, targetLevel: 9 }])).rejects.toThrow();
    expect(await listPlansForPerson(db, orgA, kim)).toHaveLength(before);
    expect(await deletePlan(db, orgA, id)).toBe(kim);
  });

  it("keeps every plan, goal and action inside its organization", async () => {
    const id = (await createPlan(db, orgA, kim, { title: "Scoped", reviewOn: null }))!;
    await addGoal(db, orgA, id, goal);
    const g = (await getPlan(db, orgA, id))!.goals[0];
    await addAction(db, orgA, g.id, action);
    const a = (await getPlan(db, orgA, id))!.goals[0].actions[0];
    const gone = { ok: false, reason: "not-found" };
    expect(await getPlan(db, orgB, id)).toBeNull();
    expect(await listPlans(db, orgB)).toEqual([]);
    expect(await listPlansForPerson(db, orgB, kim)).toEqual([]);
    expect(await createPlan(db, orgB, kim, { title: "x", reviewOn: null })).toBeNull();
    expect(await updatePlan(db, orgB, id, { title: "x", reviewOn: null })).toEqual(gone);
    expect(await setPlanStatus(db, orgB, id, "close")).toBe("not-found");
    expect(await addGoal(db, orgB, id, goal)).toEqual(gone);
    expect(await updateGoal(db, orgB, g.id, goal)).toEqual(gone);
    expect(await deleteGoal(db, orgB, g.id)).toEqual(gone);
    expect(await addAction(db, orgB, g.id, action)).toEqual(gone);
    expect(await updateAction(db, orgB, a.id, action)).toEqual(gone);
    expect(await deleteAction(db, orgB, a.id)).toEqual(gone);
    expect(await deletePlan(db, orgB, id)).toBeNull();
    expect((await getPlan(db, orgA, id))!.goals[0].actions).toHaveLength(1);
    expect(await deletePlan(db, orgA, id)).toBe(kim);
    expect(await db.select().from(devGoal).where(eq(devGoal.planId, id))).toEqual([]);
  });

  it("puts plans in the person's download, and deletes them with the person", async () => {
    const [p] = await db.insert(organization).values({ name: "Plans C" }).returning();
    const added = await addPerson(db, p.id, { name: "Ana Ruiz", email: "ana@plans-c.test", jobTitle: null, teamId: null });
    if (!added.ok) throw new Error("person");
    const id = (await createPlan(db, p.id, added.id, { title: "Growth", reviewOn: "2027-06-30" }))!;
    await addGoal(db, p.id, id, goal);
    const g = (await getPlan(db, p.id, id))!.goals[0];
    await addAction(db, p.id, g.id, action);
    const exported = await exportPerson(db, p.id, added.id);
    expect(exported?.developmentPlans).toEqual([
      {
        title: "Growth",
        status: "open",
        reviewOn: "2027-06-30",
        startedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        noticeReadOn: null,
        sharedWithManager: false,
        notes: [],
        checkInRhythm: "none",
        nextCheckInOn: null,
        checkIns: [],
        goals: [{ ...goal, yourOwnView: null, actions: [{ text: action.text, kind: action.kind, dueOn: action.dueOn, status: action.status }] }],
      },
    ]);
    expect(await removePerson(db, p.id, added.id)).toBe("Ana Ruiz");
    expect(await db.select().from(devPlan).where(eq(devPlan.id, id))).toEqual([]);
    expect(await db.select().from(devAction).where(eq(devAction.goalId, g.id))).toEqual([]);
    await db.delete(organization).where(eq(organization.id, p.id));
  });

  it("deletes closed plans the set number of months after closing, and leaves open ones", async () => {
    expect(await saveRetentionSettings(db, orgA, { inviteDays: 30, commentMonths: 24, planMonths: 6, reviewMonths: 24 })).toBe(true);
    const closedAt = new Date("2026-01-15T00:00:00Z");
    const old = (await createPlan(db, orgA, kim, { title: "Old", reviewOn: null }))!;
    const open = (await createPlan(db, orgA, kim, { title: "Still open", reviewOn: null }))!;
    const reopened = (await createPlan(db, orgA, kim, { title: "Reopened", reviewOn: null }))!;
    const theirs = (await createPlan(db, orgB, other, { title: "Other org", reviewOn: null }))!;
    await setPlanStatus(db, orgA, old, "close", closedAt);
    await setPlanStatus(db, orgA, reopened, "close", closedAt);
    await setPlanStatus(db, orgA, reopened, "reopen");
    await setPlanStatus(db, orgB, theirs, "close", closedAt);
    const fiveMonths = await cleanUpOrganization(db, orgA, new Date("2026-06-14T00:00:00Z"));
    expect(fiveMonths.plans).toBe(0);
    // A day short of six months, it is kept.
    expect((await cleanUpOrganization(db, orgA, new Date("2026-07-14T23:59:00Z"))).plans).toBe(0);
    const later = await cleanUpOrganization(db, orgA, new Date("2026-07-16T00:00:00Z"));
    expect(later.plans).toBe(1);
    expect(await getPlan(db, orgA, old)).toBeNull();
    expect(await getPlan(db, orgA, open)).not.toBeNull();
    expect(await getPlan(db, orgA, reopened)).not.toBeNull();
    expect(await getPlan(db, orgB, theirs)).not.toBeNull();
  });
});
