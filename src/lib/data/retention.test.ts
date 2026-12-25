/**
 * The retention cleanup against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI): each rule deletes what it should, results
 * and the 5-response floor still hold afterwards, and runs are repeatable.
 */
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { activity, aiThemes, answer, assessment, draftAnswer, invite, organization, response } from "@/db/schema";
import { parsePeople } from "@/lib/invites/parse";
import { validateRetention } from "@/lib/privacy/retention";
import type { Answers } from "@/lib/survey/answers";
import { AI_AFTER_DELETE, generateAiThemes } from "./ai";
import { changeAssessmentStatus, setCloseDate } from "./assessments";
import { createAssessment, listTemplates } from "./builder";
import { addInvites, getInviteCounts, issueFirstLinks, issueReminderLinks, listInvites } from "./invites";
import { getResults } from "./results";
import { cleanUpOrganization, getRetentionSettings, saveRetentionSettings } from "./retention";
import { getSurveySections, lookUpLink, saveProgress, submitResponse } from "./survey";

describe("validateRetention", () => {
  it("accepts whole numbers within the limits and explains anything else", () => {
    expect(validateRetention({ inviteDays: " 30 ", commentMonths: "24", planMonths: "12", reviewMonths: "24" })).toEqual({
      ok: true,
      settings: { inviteDays: 30, commentMonths: 24, planMonths: 12, reviewMonths: 24 },
    });
    expect(validateRetention({ inviteDays: "0", commentMonths: "1.5", planMonths: "999", reviewMonths: "" })).toEqual({
      ok: false,
      errors: {
        inviteDays: "Enter a whole number of days from 1 to 3650.",
        commentMonths: "Enter a whole number of months from 1 to 120.",
        planMonths: "Enter a whole number of months from 1 to 120.",
        reviewMonths: "Enter a whole number of months from 1 to 120.",
      },
    });
  });
});

const hasDb = Boolean(process.env.DATABASE_URL);
const DAY = 86_400_000;

describe.skipIf(!hasDb)("retention cleanup (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgId = "";
  const orgIds: string[] = [];

  /**
   * An open pulse with `sent` people answering in full and one with saved progress only.
   * Closed at `closedAt`, by hand, or (byDate) only by its close date passing.
   */
  async function survey(name: string, sent: number, closedAt: Date, { org = orgId, byDate = false } = {}) {
    const pulse = (await listTemplates(db, org)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, org, pulse.id, name))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    const emails = Array.from({ length: sent + 1 }, (_, n) => `p${n}-${id.slice(0, 8)}@retention.test`);
    await addInvites(db, org, id, parsePeople(emails.map((e) => `${e}, Sales`).join("\n")).people);
    const issued = await issueFirstLinks(db, org, id);
    if (!issued.ok) throw new Error("links");
    const sections = await getSurveySections(db, id);
    const all: Answers = {};
    sections.flatMap((s) => s.items).forEach((i, n) => {
      all[i.id] = i.type === "rating" ? { rating: (n % 5) + 1 } : { comment: `Meetings run long and we need more time to plan, says person ${n}.` };
    });
    for (const link of issued.links.slice(0, sent)) expect((await submitResponse(db, link.token, all)).ok).toBe(true);
    const draftToken = issued.links[sent].token;
    expect(await saveProgress(db, draftToken, all)).toBe("saved");
    if (byDate) {
      await db.update(assessment).set({ closeAt: closedAt }).where(eq(assessment.id, id));
    } else {
      expect(await changeAssessmentStatus(db, org, id, "close")).toBe("ok");
      await db.update(assessment).set({ resultsFrozenAt: closedAt }).where(eq(assessment.id, id));
    }
    return { id, tokens: issued.links.map((l) => l.token), draftToken };
  }

  beforeAll(async () => {
    [{ id: orgId }] = await db.insert(organization).values({ name: "Retention Co" }).returning();
    orgIds.push(orgId);
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, orgIds));
    await client.end();
  });

  it("has safe defaults and saves an organization's own settings", async () => {
    expect(await getRetentionSettings(db, orgId)).toEqual({ inviteDays: 30, commentMonths: 24, planMonths: 12, reviewMonths: 24 });
    const [other] = await db.insert(organization).values({ name: "Other Co" }).returning();
    orgIds.push(other.id);
    expect(await saveRetentionSettings(db, other.id, { inviteDays: 7, commentMonths: 3, planMonths: 6, reviewMonths: 24 })).toBe(true);
    expect(await getRetentionSettings(db, other.id)).toEqual({ inviteDays: 7, commentMonths: 3, planMonths: 6, reviewMonths: 24 });
    expect(await getRetentionSettings(db, orgId)).toEqual({ inviteDays: 30, commentMonths: 24, planMonths: 12, reviewMonths: 24 });
  });

  it("deletes saved progress at close, emails and links after the set days, and comments after the set months; results and the floor stay", async () => {
    const closed = new Date("2026-01-10T12:00:00Z");
    const big = await survey("Five answered", 5, closed);
    const small = await survey("Four answered", 4, closed);
    const before = await getResults(db, orgId, big.id);
    if (before.state !== "ready") throw new Error("expected results");
    expect(before.comments.length).toBeGreaterThan(0);
    expect((await getResults(db, orgId, small.id)).state).toBe("locked");
    await db.insert(aiThemes).values({
      assessmentId: big.id,
      responses: 5,
      content: { themes: [{ name: "Time", summary: "Meetings run long.", count: 5, quotes: ["Meetings run long"] }] },
    });

    // The day after closing: only unsent saved progress goes.
    const day1 = await cleanUpOrganization(db, orgId, new Date(closed.getTime() + DAY));
    expect(day1).toEqual({ drafts: expect.any(Number), invites: 0, comments: 0, plans: 0, reviews: 0 });
    expect(day1.drafts).toBeGreaterThan(0);
    const bigInvites = db.select({ id: invite.id }).from(invite).where(eq(invite.assessmentId, big.id));
    expect(await db.select().from(draftAnswer).where(inArray(draftAnswer.inviteId, bigInvites))).toEqual([]);

    // 31 days on: emails and links are gone, counts and results stay.
    const day31 = await cleanUpOrganization(db, orgId, new Date(closed.getTime() + 31 * DAY));
    expect(day31.invites).toBe(11);
    const rows = await db.select({ email: invite.email }).from(invite).where(eq(invite.assessmentId, big.id));
    expect(rows).toHaveLength(6);
    expect(rows.every((r) => r.email === "")).toBe(true);
    expect(await listInvites(db, orgId, big.id)).toEqual([]);
    expect(await getInviteCounts(db, orgId, big.id)).toEqual({ invited: 6, sent: 6, responses: 5 });
    expect((await lookUpLink(db, big.draftToken)).state).toBe("invalid");
    expect(await getResults(db, orgId, big.id)).toEqual(before);
    expect((await getResults(db, orgId, small.id)).state).toBe("locked");
    // It can't be reopened to send links again.
    expect(await changeAssessmentStatus(db, orgId, big.id, "reopen")).toBe("data-deleted");

    // 25 months on: comments are gone; scores, groups and theme counts stay; the small one stays locked.
    const later = await cleanUpOrganization(db, orgId, new Date(closed.getTime() + 25 * 31 * DAY));
    expect(later.comments).toBeGreaterThan(0);
    const responsesHere = db.select({ id: response.id }).from(response).where(eq(response.assessmentId, big.id));
    const stillThere = await db.select({ comment: answer.comment }).from(answer).where(inArray(answer.responseId, responsesHere));
    expect(stillThere.every((a) => a.comment === null)).toBe(true);
    const after = await getResults(db, orgId, big.id);
    if (after.state !== "ready") throw new Error("expected results");
    expect(after.scores).toEqual(before.scores);
    expect(after.groups).toEqual(before.groups);
    expect(after.responses).toBe(5);
    expect(after.comments).toEqual([]);
    expect(after.themes.map((t) => [t.name, t.count, t.examples])).toEqual(before.themes.map((t) => [t.name, t.count, []]));
    expect(JSON.stringify(after)).not.toContain("Meetings run long");
    const [ai] = await db.select({ content: aiThemes.content }).from(aiThemes).where(eq(aiThemes.assessmentId, big.id));
    expect(ai.content.themes).toEqual([{ name: "Time", summary: "", count: 5, quotes: [] }]);
    expect((await getResults(db, orgId, small.id)).state).toBe("locked");
    // The comments of the survey under the floor go too.
    const smallResponses = db.select({ id: response.id }).from(response).where(eq(response.assessmentId, small.id));
    const smallAnswers = await db.select({ comment: answer.comment }).from(answer).where(inArray(answer.responseId, smallResponses));
    expect(smallAnswers.length).toBeGreaterThan(0);
    expect(smallAnswers.every((a) => a.comment === null)).toBe(true);

    // Running again changes nothing.
    expect(await cleanUpOrganization(db, orgId, new Date(closed.getTime() + 26 * 31 * DAY))).toEqual({ drafts: 0, invites: 0, comments: 0, plans: 0, reviews: 0 });

    // The activity record says a cleanup happened, naming nobody.
    const logged = await db
      .select({ who: activity.actorEmail, subject: activity.subject })
      .from(activity)
      .where(and(eq(activity.organizationId, orgId), eq(activity.action, "retention_cleanup")));
    // The emails and the comments; not the saved progress, which would say that someone had started.
    expect(logged.length).toBe(2);
    expect(logged.every((l) => l.who === "Talentz" && l.subject === null)).toBe(true);
  });

  it("cleans a survey closed only by its date, which can't then be taken back, and refuses AI themes once names can't be removed", async () => {
    const closed = new Date(Date.now() - 40 * DAY);
    const [other] = await db.insert(organization).values({ name: "Untouched Co" }).returning();
    orgIds.push(other.id);
    const mine = await survey("Closed by date", 5, closed, { byDate: true });
    const theirs = await survey("Other org", 5, closed, { org: other.id });

    const result = await cleanUpOrganization(db, orgId, new Date());
    expect(result.invites).toBe(6);
    const [row] = await db.select().from(assessment).where(eq(assessment.id, mine.id));
    expect(row.invitesDeletedAt).not.toBeNull();
    expect(row.status).toBe("open");
    // Another organization's survey is left alone.
    const theirInvites = await db.select({ email: invite.email }).from(invite).where(eq(invite.assessmentId, theirs.id));
    expect(theirInvites.every((i) => i.email !== "")).toBe(true);

    // A new close date would reopen it: refused, and nothing changes.
    expect(await setCloseDate(db, orgId, mine.id, new Date(Date.now() + 10 * DAY))).toBe("data-deleted");
    expect(await setCloseDate(db, orgId, mine.id, null)).toBe("data-deleted");
    const [same] = await db.select({ closeAt: assessment.closeAt }).from(assessment).where(eq(assessment.id, mine.id));
    expect(same.closeAt).toEqual(closed);
    expect((await getResults(db, orgId, mine.id)).state).toBe("ready");

    // Comments are still kept, but names can't be taken out of them, so the AI is never asked.
    const completeJson = vi.fn(async () => JSON.stringify({ themes: [] }));
    expect(await generateAiThemes(db, orgId, mine.id, { completeJson })).toEqual({ ok: false, error: AI_AFTER_DELETE });
    expect(completeJson).not.toHaveBeenCalled();
  });

  it("leaves open surveys alone, and reminders never go to emptied rows", async () => {
    const pulse = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgId, pulse.id, "Still open"))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    await addInvites(db, orgId, id, parsePeople(`open-${id.slice(0, 8)}@retention.test`).people);
    const issued = await issueFirstLinks(db, orgId, id);
    if (!issued.ok) throw new Error("links");
    await saveProgress(db, issued.links[0].token, {});
    // Only this organization: other test files share the database.
    expect(await cleanUpOrganization(db, orgId, new Date(Date.now() + 5000 * DAY))).toMatchObject({ invites: 0 });
    expect((await lookUpLink(db, issued.links[0].token)).state).toBe("open");
    // A row emptied by an earlier cleanup is never sent a reminder.
    await db.update(invite).set({ email: "" }).where(eq(invite.assessmentId, id));
    const reminded = await issueReminderLinks(db, orgId, id);
    expect(reminded.ok && reminded.links).toEqual([]);
  });
});
