/** Repeating surveys against a real Postgres (skipped without DATABASE_URL; always runs in CI). */
import { and, asc, eq, ne } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { activity, assessment, invite, item, organization, user } from "@/db/schema";
import { addDays, addMonths, isoDay } from "@/lib/dev-plans/check-ins";
import type { Email } from "@/lib/email";
import { parsePeople } from "@/lib/invites/parse";
import type { ScheduleInput } from "@/lib/survey/schedule";
import { syncBundledTemplates } from "@/templates/sync";
import { changeAssessmentStatus, getAssessment } from "./assessments";
import { createAssessment, listTemplates } from "./builder";
import { addInvites, getInviteCounts, issueReminderLinks, listInvites } from "./invites";
import { setOngoing } from "./ongoing";
import { createRerun } from "./reruns";
import { nextRound, runScheduledSurveys, saveSchedule, stopSchedule } from "./schedule";
import { lookUpLink } from "./survey";

const hasDb = Boolean(process.env.DATABASE_URL);
const today = isoDay(new Date());
const at = (day: string) => new Date(`${day}T13:23:00Z`);
const plan = (over: Partial<ScheduleInput> = {}): ScheduleInput => ({ everyMonths: 1, opensOn: addDays(today, 30), openDays: 14, samePeople: true, ...over });

describe.skipIf(!hasDb)("repeating surveys (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let org = "";
  let other = "";

  beforeAll(async () => {
    await syncBundledTemplates(db);
    [{ id: other }] = await db.insert(organization).values({ name: "Other" }).returning();
  });
  beforeEach(async () => {
    [{ id: org }] = await db.insert(organization).values({ name: "Pulse Co" }).returning();
  });
  afterEach(async () => {
    await db.delete(user).where(eq(user.organizationId, org));
    await db.delete(organization).where(eq(organization.id, org));
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(eq(organization.id, other));
    await client.end();
  });

  const draft = async (people = "ada@pulse.test, Design\nbo@pulse.test, Sales\ncy@pulse.test") => {
    const t = (await listTemplates(db, org)).find((x) => x.name === "New joiner survey")!;
    const id = (await createAssessment(db, org, t.id, "Pulse"))!;
    await setOngoing(db, org, id, false);
    if (people) await addInvites(db, org, id, parsePeople(people).people);
    return id;
  };
  const opened = async () => {
    const id = await draft();
    expect(await changeAssessmentStatus(db, org, id, "open")).toBe("ok");
    return id;
  };
  const saved = async (id: string, s = plan()) => {
    const r = await saveSchedule(db, org, id, s);
    if (!r.ok) throw new Error(r.reason);
    return r.id;
  };
  const run = async (day: string, send?: (e: Email) => Promise<void>) => {
    const sent: Email[] = [];
    const totals = await runScheduledSurveys(db, { now: at(day), demo: false, orgId: org, send: send ?? (async (e) => void sent.push(e)) });
    return { totals, sent };
  };
  const practitioner = (email: string, role: "owner" | "practitioner" | "manager") =>
    db.insert(user).values({ id: crypto.randomUUID(), name: "P", email, organizationId: org, organizationRole: role });

  it("doesn't carry over people who were told their address was for one survey only", async () => {
    const next = await saved(await opened());
    expect(await listInvites(db, org, next)).toHaveLength(0);
  });

  it("tells people when their address is kept for the next round", async () => {
    const day = addDays(today, 30);
    const token = async (samePeople: boolean) => {
      await saved(await draft("ada@pulse.test"), plan({ samePeople }));
      return (await run(day)).sent[0].text.match(/\/s\/([A-Za-z0-9_-]{43})/)![1];
    };
    expect(await lookUpLink(db, await token(true))).toMatchObject({ repeats: true });
    expect(await lookUpLink(db, await token(false))).toMatchObject({ repeats: false });
  });

  it("makes the next round now, with the people and groups but nothing about who answered", async () => {
    const id = await opened();
    await db.update(assessment).set({ repeatPeople: true }).where(eq(assessment.id, id));
    await db.update(invite).set({ used: true, sentAt: new Date() }).where(and(eq(invite.assessmentId, id), eq(invite.email, "ada@pulse.test")));
    const next = await saved(id);
    expect(await getAssessment(db, org, next)).toMatchObject({ status: "draft", round: 2, parentAssessmentId: id, opensOn: plan().opensOn, repeatMonths: 1 });
    const people = await db.select().from(invite).where(eq(invite.assessmentId, next)).orderBy(asc(invite.email));
    expect(people.map((p) => [p.email, p.groupTag, p.used, p.sentAt])).toEqual([
      ["ada@pulse.test", "Design", false, null],
      ["bo@pulse.test", "Sales", false, null],
      ["cy@pulse.test", null, false, null],
    ]);
    expect(await nextRound(db, org, id)).toMatchObject({ id: next, round: 2 });
  });

  it("leaves the list empty when a new one is wanted", async () => {
    const next = await saved(await opened(), plan({ samePeople: false }));
    expect(await listInvites(db, org, next)).toHaveLength(0);
  });

  it("refuses other organizations, ongoing surveys, 360s and a survey that already has a newer round", async () => {
    const id = await opened();
    expect(await saveSchedule(db, other, id, plan())).toEqual({ ok: false, reason: "not-found" });
    const next = await saved(id);
    expect(await saveSchedule(db, org, id, plan())).toEqual({ ok: false, reason: "newer-round" });
    expect(await stopSchedule(db, other, next)).toBe(false);
    expect(await nextRound(db, other, id)).toBeNull();

    const ongoing = await draft("");
    await setOngoing(db, org, ongoing, true);
    expect(await saveSchedule(db, org, ongoing, plan())).toEqual({ ok: false, reason: "not-possible" });
    await db.update(assessment).set({ ongoing: false, kind: "feedback_360" }).where(eq(assessment.id, ongoing));
    expect(await saveSchedule(db, org, ongoing, plan())).toEqual({ ok: false, reason: "not-possible" });
  });

  it("makes only one next round when pressed twice", async () => {
    const id = await opened();
    const both = await Promise.all([saveSchedule(db, org, id, plan()), saveSchedule(db, org, id, plan())]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
  });

  it("can't be opened by hand or made ongoing until repeating is stopped", async () => {
    const id = await saved(await draft());
    expect(await changeAssessmentStatus(db, org, id, "open")).toBe("scheduled");
    expect(await setOngoing(db, org, id, true)).toBe("scheduled");
    expect(await stopSchedule(db, org, id)).toBe(true);
    expect(await stopSchedule(db, org, id)).toBe(false);
    expect(await getAssessment(db, org, id)).toMatchObject({ status: "draft", opensOn: null, repeatMonths: null });
    expect(await listInvites(db, org, id)).toHaveLength(3);
    expect(await changeAssessmentStatus(db, org, id, "open")).toBe("ok");
  });

  it("opens on its day, emails everyone a working link and makes the round after, once", async () => {
    const day = addDays(today, 30);
    const id = await saved(await draft());
    expect((await run(addDays(day, -1))).totals).toMatchObject({ opened: 0, emails: 0 });

    const { totals, sent } = await run(day);
    expect(totals).toMatchObject({ opened: 1, emails: 3, failed: 0 });
    expect(await getAssessment(db, org, id)).toMatchObject({ status: "open", opensOn: null, openedOn: day, closeAt: new Date(`${addDays(day, 14)}T23:59:59Z`) });
    expect(sent.map((e) => e.to).sort()).toEqual(["ada@pulse.test", "bo@pulse.test", "cy@pulse.test"]);
    const token = sent[0].text.match(/\/s\/([A-Za-z0-9_-]{43})/)![1];
    expect((await lookUpLink(db, token)).state).toBe("open");
    expect(await getInviteCounts(db, org, id)).toMatchObject({ invited: 3, sent: 3 });

    const next = (await nextRound(db, org, id))!;
    expect(next).toMatchObject({ status: "draft", round: 2, opensOn: addMonths(day, 1) });
    expect(await listInvites(db, org, next.id)).toHaveLength(3);
    const log = await db.select().from(activity).where(eq(activity.organizationId, org));
    expect(log.map((l) => [l.actorEmail, l.action, l.subject]).sort()).toEqual([
      ["Talentz", "assessment_opened", "Pulse"],
      ["Talentz", "invitations_sent", "Pulse"],
    ]);

    const again = await run(day);
    expect(again.totals).toMatchObject({ opened: 0, emails: 0 });
    // And the chain carries on by itself.
    expect((await run(addMonths(day, 1))).totals).toMatchObject({ opened: 1, emails: 3 });
  });

  it("carries on in the survey's own language", async () => {
    const day = addDays(today, 30);
    const id = await draft("ada@pulse.test");
    await db.update(assessment).set({ language: "es" }).where(eq(assessment.id, id));
    await saved(id);
    expect((await run(day)).sent[0].text).toContain("Hola");
    expect((await run(addMonths(day, 1))).sent[0].text).toContain("Hola");
  });

  it("opens once when two daily jobs run together, and nobody gets two links", async () => {
    const day = addDays(today, 30);
    const id = await saved(await draft());
    const [a, b] = await Promise.all([run(day), run(day)]);
    expect(a.totals.opened + b.totals.opened).toBe(1);
    expect(a.totals.emails + b.totals.emails).toBe(3);
    expect(await db.select().from(assessment).where(eq(assessment.parentAssessmentId, id))).toHaveLength(1);
  });

  it("waits while there is nobody to ask or nothing to ask, then opens late without catching up", async () => {
    const id = await saved(await draft(""), plan({ samePeople: false }));
    const day = addDays(today, 30);
    expect((await run(day)).totals.opened).toBe(0);
    await addInvites(db, org, id, parsePeople("ada@pulse.test").people);
    const kept = await db.select().from(item).where(eq(item.assessmentId, id));
    await db.delete(item).where(eq(item.assessmentId, id));
    expect((await run(addDays(day, 1))).totals.opened).toBe(0);
    await db.insert(item).values(kept);
    const late = addDays(day, 70);
    expect((await run(late)).totals).toMatchObject({ opened: 1, emails: 1 });
    const next = (await nextRound(db, org, id))!;
    expect(next.opensOn! > addDays(late, 14)).toBe(true);
    expect(await listInvites(db, org, next.id)).toHaveLength(0);
  });

  it("tries failed links again the next day, for two days", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const day = addDays(today, 30);
    const id = await saved(await draft());
    const failing = async (e: Email) => {
      if (e.to.startsWith("bo@")) throw new Error("refused");
    };
    expect((await run(day, failing)).totals).toMatchObject({ emails: 2, failed: 1 });
    expect(await getInviteCounts(db, org, id)).toMatchObject({ invited: 3, sent: 2 });
    const { sent } = await run(addDays(day, 1));
    expect(sent.map((e) => e.to)).toEqual(["bo@pulse.test"]);
    await db.update(invite).set({ sentAt: null }).where(eq(invite.assessmentId, id));
    expect((await run(addDays(day, 3))).totals.emails).toBe(0);
  });

  it("keeps someone who answered a 'failed' email as sent, so they can't be picked out or asked twice", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const day = addDays(today, 30);
    const id = await saved(await draft());
    // Delivered and answered, then the mail server's connection drops.
    const dropped = async (e: Email) => {
      if (!e.to.startsWith("bo@")) return;
      await db.update(invite).set({ used: true }).where(and(eq(invite.assessmentId, id), eq(invite.email, e.to)));
      throw new Error("connection lost bo@pulse.test");
    };
    await run(day, dropped);
    expect(await getInviteCounts(db, org, id)).toMatchObject({ invited: 3, sent: 3 });
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("bo@");
    expect((await run(addDays(day, 1))).sent).toHaveLength(0);
  });

  it("leaves a link alone that a reminder replaced while the email was failing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const day = addDays(today, 30);
    const id = await saved(await draft("bo@pulse.test"));
    let fresh = "";
    await run(day, async () => {
      const r = await issueReminderLinks(db, org, id);
      if (r.ok) fresh = r.links[0].token;
      throw new Error("refused");
    });
    expect((await lookUpLink(db, fresh)).state).toBe("open");
  });

  it("keeps the failures of a run that is cut short, to try again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const day = addDays(today, 30);
    const id = await saved(await draft(Array.from({ length: 7 }, (_, n) => `p${n}@pulse.test`).join("\n")));
    // Out of time after the first batch.
    let clock = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => clock);
    await runScheduledSurveys(db, { now: at(day), demo: false, orgId: org, budget: 1000, send: async () => {
      clock += 5000;
      throw new Error("refused");
    } });
    vi.mocked(Date.now).mockRestore();
    expect(await getInviteCounts(db, org, id)).toMatchObject({ invited: 7, sent: 0 });
    expect((await run(addDays(day, 1))).totals.emails).toBe(7);
  });

  it("won't open a round while the one before is open, or run it again by hand beside a scheduled one", async () => {
    const id = await opened();
    await db.update(assessment).set({ closeAt: at(addDays(today, 40)) }).where(eq(assessment.id, id));
    expect(await saveSchedule(db, org, id, plan())).toEqual({ ok: false, reason: "still-open" });
    const next = await saved(id, plan({ opensOn: addDays(today, 41) }));
    expect(await saveSchedule(db, org, next, plan())).toEqual({ ok: false, reason: "still-open" });
    expect(await createRerun(db, org, id)).toEqual({ ok: false, reason: "scheduled" });
    // Stopping removes the copied addresses, and running it again works once more.
    expect(await stopSchedule(db, org, next)).toBe(true);
    expect(await listInvites(db, org, next)).toHaveLength(0);
    expect((await createRerun(db, org, id)).ok).toBe(true);
  });

  it("doesn't open for access codes alone", async () => {
    const id = await saved(await draft(""));
    await db.insert(invite).values({ assessmentId: id, email: "", kind: "code", tokenHash: `code-${id}` });
    expect((await run(addDays(today, 30))).totals.opened).toBe(0);
  });

  it("tells owners and practitioners a week before, once per opening day", async () => {
    await practitioner(`own-${org}@pulse.test`, "owner");
    await practitioner(`man-${org}@pulse.test`, "manager");
    const day = addDays(today, 30);
    const id = await saved(await draft());
    expect((await run(addDays(day, -8))).sent).toHaveLength(0);
    const { sent } = await run(addDays(day, -7));
    expect(sent.map((e) => e.to)).toEqual([`own-${org}@pulse.test`]);
    expect(sent[0].text).toContain("3 people are on its list");
    expect(sent[0].text).toContain("add more people");
    expect(sent[0].text).toContain(`/dashboard/assessments/${id}/people`);
    expect((await run(addDays(day, -6))).sent).toHaveLength(0);
    // A new day is announced again.
    await saved(id, plan({ opensOn: addDays(day, 1) }));
    expect((await run(addDays(day, -6))).sent).toHaveLength(1);
  });

  it("does nothing in the demo, and leaves ordinary rounds alone", async () => {
    const day = addDays(today, 30);
    const id = await saved(await draft());
    expect(await runScheduledSurveys(db, { now: at(day), demo: true })).toEqual({ opened: 0, emails: 0, failed: 0, notices: 0 });
    expect((await getAssessment(db, org, id))!.status).toBe("draft");
    await stopSchedule(db, org, id);
    expect((await run(day)).totals.opened).toBe(0);
    await changeAssessmentStatus(db, org, id, "open");
    const rerun = await createRerun(db, org, id);
    expect(rerun.ok && (await getAssessment(db, org, rerun.id))!.opensOn).toBeNull();
    expect(await db.select().from(invite).where(and(eq(invite.assessmentId, id), ne(invite.email, "")))).toHaveLength(3);
  });
});
