/**
 * Check-ins and their reminders against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI): the rhythm and next date, recording and
 * removing check-ins inside an organization, what the person sees, and that
 * reminders go out once, on time, and never for a closed plan.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { devCheckIn, devPlan, organization, user } from "@/db/schema";
import type { Email } from "@/lib/email";
import { hashToken } from "@/lib/invites/token";
import { runCheckInReminders } from "./check-in-reminders";
import { deleteCheckIn, recordCheckIn, setCheckInRhythm } from "./check-ins";
import { addGoal, createPlan, getPlan, issuePlanLink, plansForExport, setPlanStatus, updatePlan } from "./dev-plans";
import { addPerson } from "./people";
import { acceptPlanNotice, getPersonPlan } from "./plan-page";

const hasDb = Boolean(process.env.DATABASE_URL);
const goal = { competency: "Coaching", currentLevel: 2, targetLevel: 4, why: "" };

describe.skipIf(!hasDb)("check-ins (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  let kim = "";
  let bo = "";
  const users: string[] = [];

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Checks A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Checks B" }).returning();
    const p = await addPerson(db, orgA, { name: "Kim Lee", email: "kim@checks-a.test", jobTitle: null, teamId: null });
    const q = await addPerson(db, orgB, { name: "Bo Diaz", email: "bo@checks-b.test", jobTitle: null, teamId: null });
    if (!p.ok || !q.ok) throw new Error("person");
    kim = p.id;
    bo = q.id;
    const people = [
      { id: "checks-owner-a", email: "owner@checks-a.test", organizationId: orgA, organizationRole: "owner" as const },
      { id: "checks-prac-a", email: "prac@checks-a.test", organizationId: orgA, organizationRole: "practitioner" as const },
      { id: "checks-mgr-a", email: "mgr@checks-a.test", organizationId: orgA, organizationRole: "manager" as const },
      { id: "checks-anon-a", email: "anon@checks-a.test", organizationId: orgA, organizationRole: "owner" as const, isAnonymous: true },
      { id: "checks-prac-b", email: "prac@checks-b.test", organizationId: orgB, organizationRole: "practitioner" as const },
    ];
    for (const u of people) {
      await db.insert(user).values({ ...u, name: u.id });
      users.push(u.id);
    }
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    if (users.length) await db.delete(user).where(inArray(user.id, users));
    await client.end();
  });

  async function plan(org = orgA, who = kim, reviewOn: string | null = null) {
    const id = (await createPlan(db, org, who, { title: "Growth", reviewOn }))!;
    await addGoal(db, org, id, goal);
    await addGoal(db, org, id, { ...goal, competency: "Listening", currentLevel: 3 });
    const goals = (await getPlan(db, org, id))!.goals.map((g) => g.id);
    return { id, goals };
  }

  it("sets the next check-in from the rhythm and moves it after each check-in", async () => {
    const { id, goals } = await plan();
    expect(await setCheckInRhythm(db, orgA, id, "monthly", "2026-12-13")).toEqual({ ok: true });
    expect((await getPlan(db, orgA, id))!).toMatchObject({ checkInRhythm: "monthly", nextCheckInOn: "2027-01-13" });

    const levels = { [goals[0]]: 3, [goals[1]]: 3 };
    expect(await recordCheckIn(db, orgA, id, { heldOn: "2027-01-10", note: "Good start.", levels }, "2027-01-10")).toEqual({ ok: true });
    let p = (await getPlan(db, orgA, id))!;
    expect(p.nextCheckInOn).toBe("2027-02-10");
    expect(p.checkIns).toEqual([{ id: expect.any(String), heldOn: "2027-01-10", note: "Good start.", levels }]);

    expect(await setCheckInRhythm(db, orgA, id, "quarterly", "2027-01-12")).toEqual({ ok: true });
    expect((await getPlan(db, orgA, id))!.nextCheckInOn).toBe("2027-04-10");
    // An earlier check-in recorded late doesn't move the date back.
    await recordCheckIn(db, orgA, id, { heldOn: "2026-12-20", note: "", levels }, "2027-01-12");
    p = (await getPlan(db, orgA, id))!;
    expect(p.checkIns.map((c) => c.heldOn)).toEqual(["2026-12-20", "2027-01-10"]);
    expect(p.nextCheckInOn).toBe("2027-04-10");

    // Removing the latest one goes back to the one before.
    expect(await deleteCheckIn(db, orgA, id, p.checkIns[1].id, "2027-01-12")).toEqual({ ok: true });
    expect((await getPlan(db, orgA, id))!.nextCheckInOn).toBe("2027-03-20");
    expect(await setCheckInRhythm(db, orgA, id, "none", "2027-01-12")).toEqual({ ok: true });
    expect((await getPlan(db, orgA, id))!.nextCheckInOn).toBeNull();
  });

  it("follows the review date when check-ins are on it", async () => {
    const { id, goals } = await plan(orgA, kim, "2027-03-01");
    await setCheckInRhythm(db, orgA, id, "review_date", "2026-12-13");
    expect((await getPlan(db, orgA, id))!.nextCheckInOn).toBe("2027-03-01");
    expect(await updatePlan(db, orgA, id, { title: "Growth", reviewOn: "2027-04-15" })).toEqual({ ok: true });
    expect((await getPlan(db, orgA, id))!.nextCheckInOn).toBe("2027-04-15");
    await recordCheckIn(db, orgA, id, { heldOn: "2027-04-15", note: "Review held.", levels: { [goals[0]]: 4, [goals[1]]: 4 } }, "2027-04-15");
    expect((await getPlan(db, orgA, id))!.nextCheckInOn).toBeNull();
  });

  it("keeps check-ins inside the organization, and refuses them on closed plans or changed goals", async () => {
    const { id, goals } = await plan();
    const levels = { [goals[0]]: 3, [goals[1]]: 3 };
    const input = { heldOn: "2026-12-13", note: "", levels };
    expect(await setCheckInRhythm(db, orgB, id, "monthly", "2026-12-13")).toEqual({ ok: false, reason: "not-found" });
    expect(await recordCheckIn(db, orgB, id, input, "2026-12-13")).toEqual({ ok: false, reason: "not-found" });
    // Levels for a goal from another plan, or missing a goal, save nothing.
    const other = await plan(orgB, bo);
    expect(await recordCheckIn(db, orgA, id, { ...input, levels: { [goals[0]]: 3, [other.goals[0]]: 3 } }, "2026-12-13")).toEqual({ ok: false, reason: "goals-changed" });
    expect(await recordCheckIn(db, orgA, id, { ...input, levels: { [goals[0]]: 3 } }, "2026-12-13")).toEqual({ ok: false, reason: "goals-changed" });
    expect(await db.select().from(devCheckIn).where(eq(devCheckIn.planId, id))).toEqual([]);

    await recordCheckIn(db, orgA, id, input, "2026-12-13");
    const checkInId = (await getPlan(db, orgA, id))!.checkIns[0].id;
    expect(await deleteCheckIn(db, orgB, id, checkInId, "2026-12-13")).toEqual({ ok: false, reason: "not-found" });
    expect(await deleteCheckIn(db, orgB, other.id, checkInId, "2026-12-13")).toEqual({ ok: false, reason: "not-found" });
    expect(await deleteCheckIn(db, orgA, other.id, checkInId, "2026-12-13")).toEqual({ ok: false, reason: "not-found" });

    await setPlanStatus(db, orgA, id, "close");
    expect(await recordCheckIn(db, orgA, id, input, "2026-12-13")).toEqual({ ok: false, reason: "closed" });
    expect(await setCheckInRhythm(db, orgA, id, "monthly", "2026-12-13")).toEqual({ ok: false, reason: "closed" });
    expect(await deleteCheckIn(db, orgA, id, checkInId, "2026-12-13")).toEqual({ ok: false, reason: "closed" });
    expect((await getPlan(db, orgA, id))!.checkIns).toHaveLength(1);
  });

  it("shows check-ins on the person's page and in their download", async () => {
    const { id, goals } = await plan();
    await setCheckInRhythm(db, orgA, id, "monthly", "2026-12-13");
    await recordCheckIn(db, orgA, id, { heldOn: "2026-12-13", note: "First one.", levels: { [goals[0]]: 3, [goals[1]]: 4 } }, "2026-12-13");
    const link = await issuePlanLink(db, orgA, id);
    if (!link.ok) throw new Error("link");
    await acceptPlanNotice(db, link.token);
    const seen = (await getPersonPlan(db, link.token))!;
    expect(seen.nextCheckInOn).toBe("2027-01-13");
    expect(seen.checkIns).toEqual([{ id: expect.any(String), heldOn: "2026-12-13", note: "First one.", levels: { [goals[0]]: 3, [goals[1]]: 4 } }]);
    const exported = (await plansForExport(db, orgA, kim)).find((p) => p.checkIns.length && p.nextCheckInOn === "2027-01-13")!;
    expect(exported).toMatchObject({
      checkInRhythm: "monthly",
      checkIns: [{ on: "2026-12-13", note: "First one.", levels: [{ competency: "Coaching", level: 3 }, { competency: "Listening", level: 4 }] }],
    });
  });

  describe("reminders", () => {
    // Each test starts with no other plan of ours due.
    beforeEach(async () => {
      await db.update(devPlan).set({ checkInRhythm: "none", nextCheckInOn: null }).where(inArray(devPlan.orgId, [orgA, orgB]));
    });

    const run = async (today: string) => {
      const sent: Email[] = [];
      const totals = await runCheckInReminders(db, { now: new Date(`${today}T08:00:00Z`), send: async (e) => void sent.push(e), demo: false });
      // Other test files' organizations may have plans too; look only at ours.
      return { totals, sent: sent.filter((e) => /@checks-[ab]\.test$/.test(e.to)) };
    };

    it("emails the person and the organization's practitioners a week before, once, and never once the plan is closed", async () => {
      const { id } = await plan();
      const link = await issuePlanLink(db, orgA, id, new Date(), "email");
      if (!link.ok) throw new Error("link");
      await setCheckInRhythm(db, orgA, id, "monthly", "2030-01-10");
      // Next check-in 2030-02-10: nothing until 2030-02-03.
      expect((await run("2030-02-02")).sent).toEqual([]);
      const due = await run("2030-02-03");
      expect(due.sent.map((e) => e.to).sort()).toEqual(["kim@checks-a.test", "owner@checks-a.test", "prac@checks-a.test"]);
      const toKim = due.sent.find((e) => e.to === "kim@checks-a.test")!;
      expect(toKim.subject).toContain("February 10, 2030");
      // Her emailed link is replaced by the one in the reminder.
      const url = /https?:\/\/\S+\/p\/([A-Za-z0-9_-]{43})/.exec(toKim.text)![1];
      const [row] = await db.select({ hash: devPlan.linkTokenHash, sentFor: devPlan.reminderSentFor }).from(devPlan).where(eq(devPlan.id, id));
      expect(row).toEqual({ hash: hashToken(url), sentFor: "2030-02-10" });
      expect(due.sent.find((e) => e.to === "prac@checks-a.test")!.text).toContain(`/dashboard/plans/${id}`);
      // Not again for the same date.
      expect((await run("2030-02-04")).sent).toEqual([]);

      // After the check-in, the next date gets its own reminder.
      const goals = (await getPlan(db, orgA, id))!.goals;
      await recordCheckIn(db, orgA, id, { heldOn: "2030-02-10", note: "", levels: Object.fromEntries(goals.map((g) => [g.id, 3])) }, "2030-02-10");
      expect((await run("2030-03-03")).sent).toHaveLength(3);

      // Closed: no reminder, even when one is due.
      await recordCheckIn(db, orgA, id, { heldOn: "2030-03-10", note: "", levels: Object.fromEntries(goals.map((g) => [g.id, 4])) }, "2030-03-10");
      await setPlanStatus(db, orgA, id, "close");
      expect((await run("2030-04-05")).sent).toEqual([]);
      expect((await run("2030-06-01")).sent).toEqual([]);
    });

    it("leaves copied links alone, skips the person before they have a link, and sends nothing with no rhythm or in the demo", async () => {
      const copied = await plan(orgB, bo);
      const link = await issuePlanLink(db, orgB, copied.id, new Date(), "copy");
      if (!link.ok) throw new Error("link");
      await setCheckInRhythm(db, orgB, copied.id, "quarterly", "2031-01-01");
      const r = await run("2031-03-28");
      expect(r.sent.map((e) => e.to).sort()).toEqual(["bo@checks-b.test", "prac@checks-b.test"]);
      expect(r.sent.find((e) => e.to === "bo@checks-b.test")!.text).not.toMatch(/\/p\//);
      const [row] = await db.select({ hash: devPlan.linkTokenHash }).from(devPlan).where(eq(devPlan.id, copied.id));
      expect(row.hash).toBe(hashToken(link.token));

      const noLink = await plan();
      await setCheckInRhythm(db, orgA, noLink.id, "monthly", "2032-01-01");
      const off = await plan();
      await db.update(devPlan).set({ nextCheckInOn: "2032-02-01" }).where(eq(devPlan.id, off.id));
      const demoSent: Email[] = [];
      await runCheckInReminders(db, { now: new Date("2032-01-30T08:00:00Z"), send: async (e) => void demoSent.push(e), demo: true });
      expect(demoSent).toEqual([]);
      expect((await run("2032-01-30")).sent.map((e) => e.to).sort()).toEqual(["owner@checks-a.test", "prac@checks-a.test"]);
    });

    it("sends practitioners one summary when many are due, and still reminds each person", async () => {
      const ids: string[] = [];
      for (let n = 0; n < 12; n++) {
        const { id } = await plan();
        ids.push(id);
        await setCheckInRhythm(db, orgA, id, "monthly", "2035-01-01");
      }
      const link = await issuePlanLink(db, orgA, ids[0], new Date(), "email");
      if (!link.ok) throw new Error("link");

      // Nothing is marked as reminded while a summary can't be sent.
      const down = await runCheckInReminders(db, { now: new Date("2035-01-30T08:00:00Z"), send: async () => Promise.reject(new Error("SMTP down")), demo: false });
      expect(down.failed).toBeGreaterThanOrEqual(1);

      // Codes, not names, while pseudonymous mode is on; and one bad mailbox doesn't hold up the rest.
      await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, orgA));
      const coded: Email[] = [];
      await runCheckInReminders(db, {
        now: new Date("2035-01-30T08:00:00Z"),
        send: async (e) => {
          if (e.to === "owner@checks-a.test") throw new Error("no mailbox");
          coded.push(e);
        },
        demo: false,
      });
      await db.update(organization).set({ pseudonymous: false }).where(eq(organization.id, orgA));
      const toPrac = coded.find((e) => e.to === "prac@checks-a.test")!;
      expect(toPrac.text).toMatch(/^- P-\d{4}/m);
      expect(toPrac.text).not.toContain("Kim");
      expect(coded.some((e) => e.to === "kim@checks-a.test")).toBe(true);
      await db.update(devPlan).set({ reminderSentFor: null }).where(inArray(devPlan.id, ids));

      const { sent } = await run("2035-01-30");
      expect(sent.map((e) => e.to).sort()).toEqual(["kim@checks-a.test", "owner@checks-a.test", "prac@checks-a.test"]);
      const summary = sent.find((e) => e.to === "prac@checks-a.test")!;
      expect(summary.subject).toBe("12 plan check-ins due in the next week");
      expect(summary.text.match(/^- Kim Lee/gm)).toHaveLength(10);
      expect(summary.text).toContain("And 2 more.");
      expect((await run("2035-01-31")).sent).toEqual([]);
    });

    it("leaves the rest for tomorrow when the time given runs out", async () => {
      for (let n = 0; n < 7; n++) await setCheckInRhythm(db, orgA, (await plan()).id, "monthly", "2036-01-01");
      const sent: Email[] = [];
      const now = new Date("2036-01-30T08:00:00Z");
      const clock = vi.spyOn(Date, "now").mockReturnValueOnce(0).mockReturnValueOnce(0).mockReturnValue(10);
      await runCheckInReminders(db, { now, send: async (e) => void sent.push(e), demo: false, budget: 5 });
      clock.mockRestore();
      expect(new Set(sent.map((e) => e.text)).size).toBe(5);
      expect((await run("2036-01-31")).sent).toHaveLength(4);
    });

    it("tries again the next day when an email fails, keeping the old link", async () => {
      const { id } = await plan();
      const link = await issuePlanLink(db, orgA, id, new Date(), "email");
      if (!link.ok) throw new Error("link");
      await setCheckInRhythm(db, orgA, id, "monthly", "2033-01-01");
      const failing = await runCheckInReminders(db, {
        now: new Date("2033-01-30T08:00:00Z"),
        send: async (e) => {
          if (e.to === "kim@checks-a.test") throw new Error("SMTP down");
        },
        demo: false,
      });
      expect(failing.failed).toBeGreaterThanOrEqual(1);
      const [row] = await db.select({ hash: devPlan.linkTokenHash, sentFor: devPlan.reminderSentFor }).from(devPlan).where(eq(devPlan.id, id));
      expect(row).toEqual({ hash: hashToken(link.token), sentFor: null });
      expect((await run("2033-01-31")).sent).toHaveLength(3);
    });

    it("never sends a new link when a practitioner's email fails, and never reminds about a past date", async () => {
      const { id } = await plan();
      const link = await issuePlanLink(db, orgA, id, new Date(), "email");
      if (!link.ok) throw new Error("link");
      await setCheckInRhythm(db, orgA, id, "monthly", "2034-01-01");
      const sent: string[] = [];
      await runCheckInReminders(db, {
        now: new Date("2034-01-30T08:00:00Z"),
        send: async (e) => {
          if (e.to === "prac@checks-a.test") throw new Error("SMTP down");
          sent.push(e.to);
        },
        demo: false,
      });
      expect(sent).not.toContain("kim@checks-a.test");
      const [row] = await db.select({ hash: devPlan.linkTokenHash }).from(devPlan).where(eq(devPlan.id, id));
      expect(row.hash).toBe(hashToken(link.token));

      // Closed and reopened long after: the missed date gets no reminder.
      await setPlanStatus(db, orgA, id, "close");
      await setPlanStatus(db, orgA, id, "reopen");
      expect((await run("2034-06-01")).sent).toEqual([]);
    });
  });
});
