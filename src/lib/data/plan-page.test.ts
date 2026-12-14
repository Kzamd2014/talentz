/**
 * The person's own plan page against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI): the private link, the notice before the
 * plan opens, what the person can change, and when the link stops working.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { devPlan, managerTeam, organization, user } from "@/db/schema";
import { addAction, addGoal, addPractitionerNote, createPlan, deletePlan, getPlan, issuePlanLink, plansForExport, setPlanStatus } from "./dev-plans";
import { addPerson, createTeam } from "./people";
import { acceptPlanNotice, addPersonNote, getPersonPlan, lookUpPlanLink, setActionDone, setSelfLevel, setSharing } from "./plan-page";

const hasDb = Boolean(process.env.DATABASE_URL);
const goal = { competency: "Coaching", currentLevel: 2, targetLevel: 4, why: "" };
const action = { text: "Shadow a lead", kind: "with_others" as const, dueOn: null, status: "not_started" as const };

describe.skipIf(!hasDb)("the person's plan page (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  let kim = "";
  let teamId = "";
  const users: string[] = [];

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Page A", privacyContact: "people@page-a.test" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Page B" }).returning();
    const t = await createTeam(db, orgA, { name: "Sales", groupTags: [] });
    if (!t.ok) throw new Error("team");
    teamId = t.id;
    const p = await addPerson(db, orgA, { name: "Kim Lee", email: "kim@page-a.test", jobTitle: null, teamId });
    if (!p.ok) throw new Error("person");
    kim = p.id;
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    if (users.length) await db.delete(user).where(inArray(user.id, users));
    await client.end();
  });

  async function planWithLink() {
    const id = (await createPlan(db, orgA, kim, { title: "Growth", reviewOn: null }))!;
    await addGoal(db, orgA, id, goal);
    const g = (await getPlan(db, orgA, id))!.goals[0];
    await addAction(db, orgA, g.id, action);
    const link = await issuePlanLink(db, orgA, id);
    if (!link.ok) throw new Error("link");
    return { id, token: link.token, goalId: g.id, actionId: (await getPlan(db, orgA, id))!.goals[0].actions[0].id };
  }

  it("issues a link that only an org's own plan can, storing only its hash", async () => {
    const { id, token } = await planWithLink();
    expect(await issuePlanLink(db, orgB, id)).toEqual({ ok: false, reason: "not-found" });
    const [row] = await db.select({ hash: devPlan.linkTokenHash }).from(devPlan).where(eq(devPlan.id, id));
    expect(row.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.hash).not.toContain(token);
    expect((await lookUpPlanLink(db, "not-a-token")).state).toBe("invalid");
    expect((await lookUpPlanLink(db, "A".repeat(43))).state).toBe("invalid");
  });

  it("shows the notice first, and opens the plan only once it is read", async () => {
    const { id, token, goalId, actionId } = await planWithLink();
    const link = await lookUpPlanLink(db, token);
    expect(link).toMatchObject({ state: "open", personName: "Kim Lee", orgName: "Page A", noticeAcceptedAt: null, sharedWithManager: false, hasManager: false, planMonths: 12 });
    expect(link.state === "open" && link.privacy.contact).toBe("people@page-a.test");
    // Nothing can be read or changed before the notice is read.
    expect(await getPersonPlan(db, token)).toBeNull();
    expect(await setSelfLevel(db, token, goalId, 3)).toBe("invalid");
    expect(await setActionDone(db, token, actionId, true)).toBe("invalid");
    expect(await addPersonNote(db, token, "Hi")).toBe("invalid");
    expect(await setSharing(db, token, true)).toBe("invalid");

    const at = new Date("2026-12-13T10:00:00Z");
    expect(await acceptPlanNotice(db, token, at)).toBe("ok");
    expect(await acceptPlanNotice(db, token, new Date("2027-01-01T00:00:00Z"))).toBe("ok");
    expect((await getPlan(db, orgA, id))!).toMatchObject({ noticeAcceptedAt: at, noticeAcceptedVia: "email" });
    const plan = await getPersonPlan(db, token);
    expect(plan?.goals).toEqual([
      { id: goalId, competency: "Coaching", currentLevel: 2, targetLevel: 4, selfLevel: null, managerLevel: null, why: "", actions: [{ id: actionId, text: "Shadow a lead", kind: "with_others", dueOn: null, status: "not_started" }] },
    ]);
  });

  it("lets the person give their view, mark actions done, add notes and choose sharing; nothing else", async () => {
    const { id, token, goalId, actionId } = await planWithLink();
    const other = await planWithLink();
    await acceptPlanNotice(db, token);
    expect(await setSelfLevel(db, token, goalId, 3)).toBe("ok");
    expect(await setSelfLevel(db, token, goalId, 6)).toBe("not-found");
    expect(await setSelfLevel(db, token, other.goalId, 1)).toBe("not-found");
    expect(await setActionDone(db, token, actionId, true)).toBe("ok");
    expect(await setActionDone(db, token, other.actionId, true)).toBe("not-found");
    expect(await addPersonNote(db, token, "Went well.")).toBe("ok");
    await addPractitionerNote(db, orgA, id, "Good progress.");
    expect(await setSharing(db, token, true, new Date("2026-12-14T00:00:00Z"))).toBe("ok");

    const seen = (await getPlan(db, orgA, id))!;
    expect(seen.goals[0]).toMatchObject({ currentLevel: 2, selfLevel: 3, actions: [{ status: "done" }] });
    expect(seen.notes.map((n) => [n.author, n.text])).toEqual([
      ["person", "Went well."],
      ["practitioner", "Good progress."],
    ]);
    expect(seen).toMatchObject({ sharedWithManager: true, sharingChangedAt: new Date("2026-12-14T00:00:00Z") });
    expect((await getPlan(db, orgA, other.id))!.goals[0]).toMatchObject({ selfLevel: null, actions: [{ status: "not_started" }] });

    expect(await setActionDone(db, token, actionId, false)).toBe("ok");
    expect(await setSelfLevel(db, token, goalId, null)).toBe("ok");
    expect(await setSharing(db, token, false)).toBe("ok");
    expect((await getPlan(db, orgA, id))!).toMatchObject({ sharedWithManager: false, goals: [{ selfLevel: null, actions: [{ status: "in_progress" }] }] });

    // Practitioner notes: only on an open plan in their organization.
    expect(await addPractitionerNote(db, orgB, id, "x")).toEqual({ ok: false, reason: "not-found" });
    await setSelfLevel(db, token, goalId, 4);
    const [exported] = await plansForExport(db, orgA, kim).then((all) => all.filter((p) => p.notes.length));
    expect(exported).toMatchObject({ noticeReadOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), goals: [{ yourOwnView: 4 }] });
    expect(exported.notes).toEqual([
      { by: "person", on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), text: "Went well." },
      { by: "practitioner", on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), text: "Good progress." },
    ]);
    expect(JSON.stringify(exported)).not.toMatch(/hash|token/i);
    await setPlanStatus(db, orgA, id, "close");
    expect(await addPractitionerNote(db, orgA, id, "x")).toEqual({ ok: false, reason: "closed" });
  });

  it("records when the notice was read from a copied link", async () => {
    const id = (await createPlan(db, orgA, kim, { title: "Copied", reviewOn: null }))!;
    const link = await issuePlanLink(db, orgA, id, new Date(), "copy");
    if (!link.ok) throw new Error("link");
    await acceptPlanNotice(db, link.token);
    expect((await getPlan(db, orgA, id))!.noticeAcceptedVia).toBe("copy");
  });

  it("refuses every change from an old or closed plan's link, and keeps the person's choices on reopening", async () => {
    const { id, token, goalId, actionId } = await planWithLink();
    await acceptPlanNotice(db, token);
    await setSharing(db, token, true);
    const newer = await issuePlanLink(db, orgA, id);
    if (!newer.ok) throw new Error("link");
    const refusedAll = async (t: string) => [
      await acceptPlanNotice(db, t),
      await setSelfLevel(db, t, goalId, 2),
      await setActionDone(db, t, actionId, true),
      await addPersonNote(db, t, "x"),
      await setSharing(db, t, false),
    ];
    expect(await refusedAll(token)).toEqual(Array(5).fill("invalid"));
    await setPlanStatus(db, orgA, id, "close");
    expect(await refusedAll(newer.token)).toEqual(Array(5).fill("invalid"));
    expect((await getPlan(db, orgA, id))!).toMatchObject({ sharedWithManager: true, goals: [{ selfLevel: null }], notes: [] });
    // Reopening keeps what they chose (they read the notice; sharing stays as they left it).
    await setPlanStatus(db, orgA, id, "reopen");
    expect((await getPlan(db, orgA, id))!).toMatchObject({ sharedWithManager: true, noticeAcceptedAt: expect.any(Date) });
  });

  it("stops a link when the person is removed", async () => {
    const p = await addPerson(db, orgA, { name: "Gone Soon", email: `gone-${Date.now()}@page-a.test`, jobTitle: null, teamId: null });
    if (!p.ok) throw new Error("person");
    const id = (await createPlan(db, orgA, p.id, { title: "Short", reviewOn: null }))!;
    const link = await issuePlanLink(db, orgA, id);
    if (!link.ok) throw new Error("link");
    const { removePerson } = await import("./people");
    await removePerson(db, orgA, p.id);
    expect((await lookUpPlanLink(db, link.token)).state).toBe("invalid");
  });

  it("knows whether the person's team has a manager", async () => {
    const { token } = await planWithLink();
    const [m] = await db.insert(user).values({ id: crypto.randomUUID(), name: "M", email: `m-${Date.now()}@page-a.test`, emailVerified: true, organizationId: orgA, organizationRole: "manager" }).returning();
    users.push(m.id);
    await db.insert(managerTeam).values({ userId: m.id, teamId });
    expect(await lookUpPlanLink(db, token)).toMatchObject({ hasManager: true });
  });

  it("stops the link when a new one is made, when the plan closes (even after reopening) and when it is deleted", async () => {
    const first = await planWithLink();
    const second = await issuePlanLink(db, orgA, first.id);
    if (!second.ok) throw new Error("link");
    expect((await lookUpPlanLink(db, first.token)).state).toBe("invalid");
    expect((await lookUpPlanLink(db, second.token)).state).toBe("open");

    expect(await setPlanStatus(db, orgA, first.id, "close")).toBe("ok");
    expect((await lookUpPlanLink(db, second.token)).state).toBe("invalid");
    expect(await issuePlanLink(db, orgA, first.id)).toEqual({ ok: false, reason: "closed" });
    expect(await setPlanStatus(db, orgA, first.id, "reopen")).toBe("ok");
    expect((await lookUpPlanLink(db, second.token)).state).toBe("invalid");
    expect((await getPlan(db, orgA, first.id))!.hasLink).toBe(false);

    const third = await issuePlanLink(db, orgA, first.id);
    if (!third.ok) throw new Error("link");
    expect((await lookUpPlanLink(db, third.token)).state).toBe("open");
    await deletePlan(db, orgA, first.id);
    expect((await lookUpPlanLink(db, third.token)).state).toBe("invalid");
  });
});
