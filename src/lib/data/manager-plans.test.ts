/**
 * A manager's access to development plans, against a real Postgres (skipped
 * without DATABASE_URL; always runs in CI): only shared, open plans of people
 * on their own teams, checked on every request.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { devGoal, devPlan, managerTeam, organization, person, team, user } from "@/db/schema";
import type { Email } from "@/lib/email";
import { runCheckInReminders } from "./check-in-reminders";
import { setCheckInRhythm } from "./check-ins";
import { addGoal, addPractitionerNote, createPlan, getPlan, issuePlanLink, setPlanStatus } from "./dev-plans";
import { addManagerNote, getTeamPlan, listTeamPlans, setManagerLevel } from "./manager-plans";
import { acceptPlanNotice, addPersonNote, getPersonPlan, lookUpPlanLink, setSharing } from "./plan-page";
import { addPerson, removePerson } from "./people";

const hasDb = Boolean(process.env.DATABASE_URL);
const goal = { competency: "Coaching", currentLevel: 2, targetLevel: 4, why: "" };

describe.skipIf(!hasDb)("manager access to shared plans (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (n: string) => `${n}-${run}@mplans.test`;
  let orgA = "";
  let orgB = "";
  const userIds: string[] = [];

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Manager plans A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Manager plans B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  async function newTeam(orgId: string, name: string) {
    const [t] = await db.insert(team).values({ orgId, name: `${name} ${crypto.randomUUID().slice(0, 4)}` }).returning();
    return t.id;
  }
  async function newManager(orgId: string, teamIds: string[], label = "mgr") {
    const id = crypto.randomUUID();
    await db.insert(user).values({ id, name: label, email: mail(`${label}-${id.slice(0, 4)}`), organizationId: orgId, organizationRole: "manager" });
    userIds.push(id);
    for (const teamId of teamIds) await db.insert(managerTeam).values({ userId: id, teamId });
    return id;
  }
  /** A person on a team with an open plan, a goal, and sharing on or off. */
  async function sharedPlan(orgId: string, teamId: string | null, shared: boolean, name = "Kim Lee") {
    const p = await addPerson(db, orgId, { name, email: mail(`p-${crypto.randomUUID().slice(0, 6)}`), jobTitle: "Nurse", teamId });
    if (!p.ok) throw new Error("person");
    const planId = (await createPlan(db, orgId, p.id, { title: "Grow as a lead", reviewOn: null }))!;
    await addGoal(db, orgId, planId, goal);
    const link = await issuePlanLink(db, orgId, planId, new Date(), "copy");
    if (!link.ok) throw new Error("link");
    expect(await acceptPlanNotice(db, link.token)).toBe("ok");
    if (shared) expect(await setSharing(db, link.token, true)).toBe("ok");
    return { planId, personId: p.id, token: link.token };
  }

  it("sees only shared, open plans of people on their own teams", async () => {
    const mine = await newTeam(orgA, "Wards");
    const other = await newTeam(orgA, "Clinic");
    const m = await newManager(orgA, [mine]);
    const shared = await sharedPlan(orgA, mine, true);
    const unshared = await sharedPlan(orgA, mine, false);
    const otherTeam = await sharedPlan(orgA, other, true);
    const noTeam = await sharedPlan(orgA, null, true);

    expect((await listTeamPlans(db, orgA, m)).map((p) => p.id)).toEqual([shared.planId]);
    expect(await getTeamPlan(db, orgA, m, shared.planId)).toMatchObject({ title: "Grow as a lead", person: { name: "Kim Lee", jobTitle: "Nurse" } });
    for (const p of [unshared, otherTeam, noTeam]) expect(await getTeamPlan(db, orgA, m, p.planId)).toBeNull();
    // Another organization's manager, even with the same ids, gets nothing.
    const outsider = await newManager(orgB, [await newTeam(orgB, "Wards")]);
    expect(await getTeamPlan(db, orgB, outsider, shared.planId)).toBeNull();
    expect(await getTeamPlan(db, orgA, outsider, shared.planId)).toBeNull();

    // No email, link or notice details reach the manager.
    const json = JSON.stringify(await getTeamPlan(db, orgA, m, shared.planId));
    for (const leak of ["@mplans.test", "linkKind", "notice", "hasLink", "code"]) expect(json).not.toContain(leak);
  });

  it("shares only with the team the person was on when they turned sharing on", async () => {
    const first = await newTeam(orgA, "Pharmacy");
    const second = await newTeam(orgA, "Imaging");
    const m1 = await newManager(orgA, [first], "first");
    const m2 = await newManager(orgA, [second], "second");
    const plan = await sharedPlan(orgA, first, true);
    expect(await getTeamPlan(db, orgA, m1, plan.planId)).not.toBeNull();

    // A move to another team doesn't carry the consent to the new manager, and the person sees sharing as off.
    await db.update(person).set({ teamId: second }).where(eq(person.id, plan.personId));
    expect(await getTeamPlan(db, orgA, m2, plan.planId)).toBeNull();
    expect(await getTeamPlan(db, orgA, m1, plan.planId)).toBeNull();
    expect(await lookUpPlanLink(db, plan.token)).toMatchObject({ sharedWithManager: false });
    // Turning it on again shares with the new team only.
    expect(await setSharing(db, plan.token, true)).toBe("ok");
    expect(await getTeamPlan(db, orgA, m2, plan.planId)).not.toBeNull();
    expect(await getTeamPlan(db, orgA, m1, plan.planId)).toBeNull();
  });

  it("loses access on the next request when sharing is turned off, the person moves or is removed, or the plan closes", async () => {
    const mine = await newTeam(orgA, "Theatre");
    const elsewhere = await newTeam(orgA, "Recovery");
    const m = await newManager(orgA, [mine]);
    const plan = await sharedPlan(orgA, mine, true);
    const [g] = (await getPlan(db, orgA, plan.planId))!.goals;

    expect(await addManagerNote(db, orgA, m, plan.planId, "Good progress")).toBe("ok");
    expect(await setSharing(db, plan.token, false)).toBe("ok");
    expect(await getTeamPlan(db, orgA, m, plan.planId)).toBeNull();
    expect(await addManagerNote(db, orgA, m, plan.planId, "Too late")).toBe("not-found");
    expect(await setManagerLevel(db, orgA, m, plan.planId, g.id, 3)).toBe("not-found");

    expect(await setSharing(db, plan.token, true)).toBe("ok");
    expect(await getTeamPlan(db, orgA, m, plan.planId)).not.toBeNull();
    await db.update(person).set({ teamId: elsewhere }).where(eq(person.id, plan.personId));
    expect(await getTeamPlan(db, orgA, m, plan.planId)).toBeNull();
    await db.update(person).set({ teamId: mine }).where(eq(person.id, plan.personId));

    expect(await setPlanStatus(db, orgA, plan.planId, "close")).toBeTruthy();
    expect(await getTeamPlan(db, orgA, m, plan.planId)).toBeNull();
    expect(await setPlanStatus(db, orgA, plan.planId, "reopen")).toBeTruthy();

    await removePerson(db, orgA, plan.personId);
    expect(await getTeamPlan(db, orgA, m, plan.planId)).toBeNull();
    expect(await listTeamPlans(db, orgA, m)).toEqual([]);
  });

  it("adds notes labelled as from the manager and sets their own view of each goal", async () => {
    const mine = await newTeam(orgA, "Lab");
    const m = await newManager(orgA, [mine]);
    const plan = await sharedPlan(orgA, mine, true);
    const [g] = (await getPlan(db, orgA, plan.planId))!.goals;

    expect(await addPersonNote(db, plan.token, "From me")).toBe("ok");
    expect(await addPractitionerNote(db, orgA, plan.planId, "From the people team")).toBeTruthy();
    expect(await addManagerNote(db, orgA, m, plan.planId, "From the manager")).toBe("ok");
    expect(await setManagerLevel(db, orgA, m, plan.planId, g.id, 3)).toBe("ok");
    expect(await setManagerLevel(db, orgA, m, plan.planId, g.id, 7)).toBe("not-found");
    // A goal from another plan can't be changed through this one.
    const otherPlan = await sharedPlan(orgA, mine, true, "Ana Ruiz");
    const [og] = (await getPlan(db, orgA, otherPlan.planId))!.goals;
    expect(await setManagerLevel(db, orgA, m, plan.planId, og.id, 2)).toBe("not-found");

    const seen = (await getTeamPlan(db, orgA, m, plan.planId))!;
    expect(seen.notes.map((n) => [n.author, n.text])).toEqual([
      ["person", "From me"],
      ["practitioner", "From the people team"],
      ["manager", "From the manager"],
    ]);
    expect(seen.goals[0].managerLevel).toBe(3);
    // The person and the practitioner see the manager's view and note too.
    const theirs = (await getPersonPlan(db, plan.token))!;
    expect(theirs.goals[0].managerLevel).toBe(3);
    expect(theirs.notes.at(-1)).toMatchObject({ author: "manager", text: "From the manager" });
    const [row] = await db.select({ level: devGoal.managerLevel }).from(devGoal).where(eq(devGoal.id, og.id));
    expect(row.level).toBeNull();
  });

  it("shows the person's code, not their name, in pseudonymous mode", async () => {
    const [{ id: orgP }] = await db.insert(organization).values({ name: "Manager plans P" }).returning();
    try {
      const mine = await newTeam(orgP, "Desk");
      const m = await newManager(orgP, [mine]);
      const plan = await sharedPlan(orgP, mine, true, "Secret Name");
      await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, orgP));
      const [listed] = await listTeamPlans(db, orgP, m);
      expect(listed.person).toMatch(/^P-/);
      const seen = JSON.stringify(await getTeamPlan(db, orgP, m, plan.planId));
      expect(seen).not.toContain("Secret Name");
    } finally {
      await db.delete(organization).where(eq(organization.id, orgP));
    }
  });

  it("sends check-in reminders to the team's managers only while the plan is shared", async () => {
    const mine = await newTeam(orgA, "Rota");
    const m = await newManager(orgA, [mine], "remind");
    const other = await newManager(orgA, [await newTeam(orgA, "Elsewhere")], "other");
    const plan = await sharedPlan(orgA, mine, true);
    await setCheckInRhythm(db, orgA, plan.planId, "monthly", "2040-01-10");
    const [me] = await db.select({ email: user.email }).from(user).where(eq(user.id, m));
    const [them] = await db.select({ email: user.email }).from(user).where(eq(user.id, other));
    const sendAt = async (today: string) => {
      const sent: Email[] = [];
      await runCheckInReminders(db, { now: new Date(`${today}T08:00:00Z`), send: async (e) => void sent.push(e), demo: false });
      return sent.filter((e) => e.to.endsWith("@mplans.test"));
    };
    const due = await sendAt("2040-02-03");
    const toManager = due.find((e) => e.to === me.email);
    expect(toManager?.text).toContain(`/manager/plans/${plan.planId}`);
    expect(toManager?.text).not.toMatch(/\/p\/|@mplans\.test/);
    expect(due.some((e) => e.to === them.email)).toBe(false);

    // Not shared: no email to the manager.
    expect(await setSharing(db, plan.token, false)).toBe("ok");
    await db.update(devPlan).set({ nextCheckInOn: "2040-03-10", reminderSentFor: null }).where(eq(devPlan.id, plan.planId));
    expect((await sendAt("2040-03-03")).some((e) => e.to === me.email)).toBe(false);
  });
});
