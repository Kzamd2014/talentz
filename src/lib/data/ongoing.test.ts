/** Ongoing surveys against a real Postgres (skipped without DATABASE_URL; always runs in CI). */
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { activity, answer, assessment, draftAnswer, invite, item, organization, response, trainingProgram } from "@/db/schema";
import { parsePeople } from "@/lib/invites/parse";
import { hashToken, newToken } from "@/lib/invites/token";
import { createTraining, getTraining } from "./training";
import { syncBundledTemplates } from "@/templates/sync";
import { parsePack, serializePack } from "@/lib/packs/format";
import { addCodes } from "./access-codes";
import { AI_ONGOING, generateAiThemes } from "./ai";
import { changeAssessmentStatus, getAssessment, listAssessments, setCloseDate } from "./assessments";
import { createAssessment, listTemplates } from "./builder";
import { setChannelReminders } from "./channels";
import { addInvites, getInviteCounts, issueFirstLinks, issueReminderLinks, listInvites } from "./invites";
import { setOngoing } from "./ongoing";
import { createRerun } from "./reruns";
import { getResults, RESULTS_VERSION } from "./results";
import { cleanUpOrganization } from "./retention";
import { addTemplates, assessmentAsTemplate } from "./template-library";
import { lookUpLink, submitResponse } from "./survey";

const hasDb = Boolean(process.env.DATABASE_URL);
const DAY = 86_400_000;

/** A day in the calendar quarter `n` quarters from now (UTC). */
const inQuarter = (n: number, day = 45) => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3 + 3 * n, day, 12));
};

describe.skipIf(!hasDb)("ongoing surveys (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let org = "";

  beforeAll(async () => {
    await syncBundledTemplates(db);
    [{ id: org }] = await db.insert(organization).values({ name: "Ongoing" }).returning();
  });
  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(eq(organization.id, org));
    await client.end();
  });

  const draft = async (template = "Leaver survey") => {
    const t = (await listTemplates(db, org)).find((x) => x.name === template)!;
    return (await createAssessment(db, org, t.id, "Leavers"))!;
  };
  const running = async () => {
    const id = await draft();
    expect(await changeAssessmentStatus(db, org, id, "open")).toBe("ok");
    return id;
  };

  it("says nothing on a training page either, when one of its surveys stays open", async () => {
    const id = await running();
    await answers(id, new Date());
    const program = await createTraining(db, org, { name: "Welcome day", goal: null, startsOn: "2027-01-04", endsOn: "2027-01-05", followUpDays: 60 });
    await db.update(trainingProgram).set({ afterId: id }).where(eq(trainingProgram.id, program));
    expect((await getTraining(db, org, program))!.surveys.after).toMatchObject({ id, responses: 0 });
  });

  it("tells each person the day their own link runs out, and that no AI is used", async () => {
    const id = await running();
    const token = newToken();
    const sentAt = new Date(Date.now() - 3 * DAY);
    await db.insert(invite).values({ assessmentId: id, email: "when@example.com", tokenHash: hashToken(token), sentAt });
    await db.update(organization).set({ aiProvider: "anthropic" }).where(eq(organization.id, org));
    expect(await lookUpLink(db, token)).toMatchObject({ state: "open", ongoing: true, aiOn: false, closeAt: new Date(sentAt.getTime() + 30 * DAY) });
    await db.update(organization).set({ aiProvider: null }).where(eq(organization.id, org));
    // Sooner when the whole survey closes first.
    const soon = new Date(Date.now() + DAY);
    await db.update(assessment).set({ closeAt: soon }).where(eq(assessment.id, id));
    expect(await lookUpLink(db, token)).toMatchObject({ closeAt: soon });
    await addInvites(db, org, id, parsePeople("next@example.com").people);
    expect(await issueFirstLinks(db, org, id)).toMatchObject({ ok: true, ongoing: true, closeAt: soon });
  });

  let person = 0;
  /** One person is added, sent a link and answers it at `at`, with one rating for every statement. */
  async function answers(id: string, at: Date, rating = 3, comment: string | null = null, dontKnow: string[] = []) {
    const token = newToken();
    await db.insert(invite).values({ assessmentId: id, email: `p${++person}@example.com`, tokenHash: hashToken(token), sentAt: new Date(at.getTime() - DAY) });
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    const given = Object.fromEntries(
      items.map((i) => [
        i.id,
        i.type === "comment"
          ? { rating: null, dontKnow: false, comment }
          : i.type === "recommend"
            ? { choice: 8 }
            : { rating: dontKnow.includes(i.id) ? null : rating, dontKnow: dontKnow.includes(i.id), comment: null },
      ]),
    );
    expect(await submitResponse(db, token, given, at)).toEqual({ ok: true });
    return token;
  }
  const many = async (id: string, n: number, at: Date, rating = 3) => {
    for (let i = 0; i < n; i++) await answers(id, at, rating);
  };

  it("start from the joiner and leaver templates, and close within a year of opening by default", async () => {
    for (const name of ["New joiner survey", "Leaver survey"]) expect(await getAssessment(db, org, await draft(name))).toMatchObject({ ongoing: true });
    expect(await getAssessment(db, org, await draft("Engagement pulse"))).toMatchObject({ ongoing: false });
    const a = await getAssessment(db, org, await running());
    const days = (a!.closeAt!.getTime() - Date.now()) / DAY;
    expect(days).toBeGreaterThan(364);
    expect(days).toBeLessThan(367);
  });

  it("store no group and only the quarter of an answer, then not even that", async () => {
    const id = await draft();
    await addInvites(db, org, id, parsePeople("ana@example.com, Sales").people);
    expect((await listInvites(db, org, id))![0].group).toBeNull();
    await db.update(invite).set({ groupTag: "Sales" }).where(eq(invite.assessmentId, id));
    await changeAssessmentStatus(db, org, id, "open");
    const issued = await issueFirstLinks(db, org, id);
    if (!issued.ok) throw new Error(issued.reason);
    const items = await db.select().from(item).where(and(eq(item.assessmentId, id), inArray(item.type, ["rating", "recommend"])));
    const all = Object.fromEntries(items.map((i) => [i.id, { rating: 4, choice: 8, dontKnow: false, comment: null }]));
    expect(await submitResponse(db, issued.links[0].token, all)).toEqual({ ok: true });
    const [r] = await db.select().from(response).where(eq(response.assessmentId, id));
    expect(r.groupTag).toBeNull();
    expect(r.submittedOn).toBe(inQuarter(0, 1).toISOString().slice(0, 10));
  });

  it("show nothing that moves when one person answers", async () => {
    const id = await running();
    const seen = async () => ({
      results: await getResults(db, org, id),
      counts: (await getInviteCounts(db, org, id))!.responses,
      list: (await listAssessments(db, org)).find((a) => a.id === id)!.responses,
    });
    const before = await seen();
    expect(before.results).toMatchObject({ state: "locked", responses: 0, ongoing: true });
    for (let i = 0; i < 7; i++) {
      await answers(id, new Date());
      expect(await seen()).toEqual(before);
    }
    // Once the quarter is over, all 7 appear together.
    expect(await getResults(db, org, id, inQuarter(1, 1))).toMatchObject({ state: "ready", responses: 7 });
    expect((await getInviteCounts(db, org, id))!.responses).toBe(7);
  });

  it("add new answers only in batches of 5 or more from quarters that are over, and never say how many wait", async () => {
    const id = await running();
    await many(id, 5, inQuarter(0), 5);
    const first = await getResults(db, org, id, inQuarter(1));
    expect(first).toMatchObject({ state: "ready", responses: 5 });

    await answers(id, inQuarter(1), 1, "I left because of my manager");
    await many(id, 3, inQuarter(1), 1);
    expect(await getResults(db, org, id, inQuarter(1))).toEqual(first);
    // The quarter is over, but only 4 are waiting.
    expect(await getResults(db, org, id, inQuarter(2, 1))).toEqual(first);
    // A fifth arrives in the next quarter: still nothing until that one is over.
    await answers(id, inQuarter(2), 1);
    expect(await getResults(db, org, id, inQuarter(2))).toEqual(first);
    const second = await getResults(db, org, id, inQuarter(3, 1));
    expect(second).toMatchObject({ state: "ready", responses: 10 });
    if (second.state !== "ready") return;
    expect(second.scores.overall.mean).toBe(3);
    expect(second.behind).toBeUndefined();
    const dates = await db.select({ on: response.submittedOn }).from(response).where(eq(response.assessmentId, id));
    expect(new Set(dates.map((d) => d.on))).toEqual(new Set(["2000-01-01"]));
    // Nor does how they are stored tell the quarters apart, for responses or answers.
    const tags = async () =>
      new Set(
        [...(await db.execute<{ tag: string }>(sql`
          select r.xmin::text as tag from response r where r.assessment_id = ${id} and r.submitted_on = '2000-01-01'
          union all select a.xmin::text from answer a join response r on r.id = a.response_id where r.assessment_id = ${id} and r.submitted_on = '2000-01-01'`))].map((r) => r.tag),
      ).size;
    expect(await tags()).toBe(1);
    await answers(id, inQuarter(3), 1);
    expect(await tags()).toBe(1);
    expect(JSON.stringify(second)).not.toContain("groupTag");
    // Nothing stored says what each batch added.
    const [row] = await db.select({ frozen: assessment.frozenResults }).from(assessment).where(eq(assessment.id, id));
    expect(row.frozen).not.toHaveProperty("history");
  });

  it("hold a batch while one statement would move by fewer than 5 ratings", async () => {
    const id = await running();
    await many(id, 5, inQuarter(0));
    await getResults(db, org, id, inQuarter(1, 1));
    const [first] = await db.select().from(item).where(and(eq(item.assessmentId, id), eq(item.type, "rating")));
    await many(id, 4, inQuarter(1));
    await answers(id, inQuarter(1), 1, null, [first.id]);
    expect(await getResults(db, org, id, inQuarter(2, 1))).toMatchObject({ responses: 5 });
    await answers(id, inQuarter(2));
    expect(await getResults(db, org, id, inQuarter(3, 1))).toMatchObject({ responses: 11 });
  });

  it("keep the same people in the figures when Talentz changes how results are worked out", async () => {
    const id = await running();
    await many(id, 5, inQuarter(0), 5);
    await getResults(db, org, id, inQuarter(1, 1));
    await many(id, 2, inQuarter(1), 1);
    const [a] = await db.select({ frozen: assessment.frozenResults }).from(assessment).where(eq(assessment.id, id));
    await db.update(assessment).set({ frozenResults: { ...a.frozen!, version: RESULTS_VERSION - 1 } }).where(eq(assessment.id, id));
    const after = await getResults(db, org, id, inQuarter(2, 1));
    expect(after).toMatchObject({ state: "ready", responses: 5 });
    if (after.state === "ready") expect(after.scores.overall.mean).toBe(5);
  });

  it("close for good, leaving out a last batch under 5 without saying so", async () => {
    const id = await running();
    await many(id, 5, inQuarter(0), 5);
    await getResults(db, org, id, inQuarter(1, 1));
    await many(id, 4, inQuarter(1), 1);
    expect(await changeAssessmentStatus(db, org, id, "close")).toBe("ok");
    const closed = await getResults(db, org, id);
    expect(closed).toMatchObject({ state: "ready", responses: 5, ongoing: true });
    expect(closed).toHaveProperty("frozenAt");
    expect(closed).not.toHaveProperty("behind");
    expect(await changeAssessmentStatus(db, org, id, "reopen")).toBe("ongoing");
    expect(await setCloseDate(db, org, id, inQuarter(2))).toBe("ongoing-closed");
  });

  it("include everyone at the close when 5 or more are waiting", async () => {
    const id = await running();
    await many(id, 6, new Date());
    expect(await changeAssessmentStatus(db, org, id, "close")).toBe("ok");
    expect(await getResults(db, org, id)).toMatchObject({ state: "ready", responses: 6 });
  });

  it("always have a close date, at most two years after they were made", async () => {
    const id = await running();
    expect(await setCloseDate(db, org, id, null)).toBe("ongoing-needs-date");
    expect(await setCloseDate(db, org, id, inQuarter(9))).toBe("ongoing-needs-date");
    expect(await setCloseDate(db, org, id, new Date(Date.now() - 1000))).toBe("ongoing-needs-date");
    expect(await setCloseDate(db, org, id, inQuarter(6))).toBe("ok");
    // Once the date has passed it can't be moved to start again.
    await db.update(assessment).set({ closeAt: new Date(Date.now() - 1000) }).where(eq(assessment.id, id));
    expect(await setCloseDate(db, org, id, inQuarter(3))).toBe("ongoing-closed");
    expect(await changeAssessmentStatus(db, org, id, "reopen")).toBe("ongoing");
    // Nor can one that runs past its two years be pushed on a year at a time.
    const old = await running();
    await db.update(assessment).set({ createdAt: new Date(Date.now() - 900 * DAY) }).where(eq(assessment.id, old));
    expect(await setCloseDate(db, org, old, new Date(Date.now() + 500 * DAY))).toBe("ongoing-needs-date");
    // A close date can't be moved once the results have frozen.
    await db.update(assessment).set({ resultsFrozenAt: new Date() }).where(eq(assessment.id, old));
    expect(await setCloseDate(db, org, old, new Date(Date.now() + 30 * DAY))).toBe("ongoing-closed");
  });

  it("refuse access codes, channel messages and reminders by hand", async () => {
    const id = await running();
    expect(await addCodes(db, org, id, 3)).toEqual({ ok: false, reason: "ongoing" });
    expect(await setChannelReminders(db, org, id, true)).toBe(false);
    expect(await issueReminderLinks(db, org, id)).toEqual({ ok: false, reason: "ongoing" });
  });

  it("take people off the list 30 days after their link was sent, whether or not they answered", async () => {
    const id = await running();
    const old = new Date(Date.now() - 31 * DAY);
    const add = async (email: string, sentAt: Date | null, used: boolean) => {
      const token = newToken();
      await db.insert(invite).values({ assessmentId: id, email, tokenHash: hashToken(token), sentAt, used });
      return token;
    };
    const late = await add("late@example.com", old, false);
    await add("done@example.com", old, true);
    await add("new@example.com", new Date(), true);
    await add("unsent@example.com", null, false);
    const emails = async () => (await listInvites(db, org, id))!.map((i) => i.email);
    // Off the list and out of use at once, before the daily cleanup runs.
    expect(await emails()).toEqual(["new@example.com", "unsent@example.com"]);
    expect((await getInviteCounts(db, org, id))!).toMatchObject({ invited: 2, sent: 1 });
    expect(await lookUpLink(db, late)).toEqual({ state: "closed" });
    expect(await submitResponse(db, late, {})).toEqual({ ok: false, reason: "closed" });
    await cleanUpOrganization(db, org);
    const rows = await db.select().from(invite).where(eq(invite.assessmentId, id));
    expect(rows.map((r) => r.email).sort()).toEqual(["", "", "new@example.com", "unsent@example.com"]);
    // What is left of the other two says nothing about them, or which of them answered.
    const left = rows.filter((r) => !r.email).map((r) => ({ ...r, id: "", tokenHash: "" }));
    expect(left[0]).toEqual(left[1]);
    expect(left[0]).toMatchObject({ used: false, sentAt: null });
    expect((await getInviteCounts(db, org, id))!).toMatchObject({ invited: 2, sent: 1 });
    expect(await emails()).toEqual(["new@example.com", "unsent@example.com"]);
    // Once it closes, the markers go too.
    await changeAssessmentStatus(db, org, id, "close");
    await cleanUpOrganization(db, org);
    expect((await db.select().from(invite).where(eq(invite.assessmentId, id))).map((r) => r.email).sort()).toEqual(["new@example.com", "unsent@example.com"]);
  });

  it("never let one person be added twice, even after their address was deleted", async () => {
    const id = await running();
    const add = (text: string) => addInvites(db, org, id, parsePeople(text).people);
    expect(await add("jo@example.com\njo+again@example.com")).toMatchObject({ added: 1, alreadyInvited: ["jo+again@example.com"] });
    await db.update(invite).set({ sentAt: new Date(Date.now() - 31 * DAY), used: true }).where(eq(invite.assessmentId, id));
    await cleanUpOrganization(db, org);
    expect(await listInvites(db, org, id)).toEqual([]);
    expect(await add("JO@example.com\njo+2@example.com\nkim@example.com")).toMatchObject({ added: 1, alreadyInvited: ["jo@example.com", "jo+2@example.com"] });
    // Someone else's survey can't be used to check who was asked here.
    expect(await addInvites(db, org, await running(), parsePeople("jo@example.com").people)).toMatchObject({ added: 1 });
  });

  it("never let one person in twice through calls at the same moment, or by switching a draft", async () => {
    const id = await running();
    await Promise.all([1, 2, 3, 4, 5].map((n) => addInvites(db, org, id, parsePeople(`kim+${n}@example.com`).people)));
    expect(await listInvites(db, org, id)).toHaveLength(1);
    const other = await draft("Engagement pulse");
    await addInvites(db, org, other, parsePeople("jo+1@example.com\njo+2@example.com").people);
    expect(await setOngoing(db, org, other, true)).toBe("same-person");
  });

  it("show the first batch at 5, not 4", async () => {
    const id = await running();
    await many(id, 4, inQuarter(0));
    expect(await getResults(db, org, id, inQuarter(1, 1))).toMatchObject({ state: "locked", responses: 0 });
    await answers(id, inQuarter(1));
    expect(await getResults(db, org, id, inQuarter(1))).toMatchObject({ state: "locked", responses: 0 });
    expect(await getResults(db, org, id, inQuarter(2, 1))).toMatchObject({ state: "ready", responses: 5 });
  });

  it("never send comments to an AI, since the names to take out are gone", async () => {
    const id = await running();
    for (let i = 0; i < 5; i++) await answers(id, inQuarter(0), 3, "priya left too");
    await getResults(db, org, id, inQuarter(1, 1));
    const client = vi.fn();
    expect(await generateAiThemes(db, org, id, client as never)).toEqual({ ok: false, error: AI_ONGOING });
    expect(client).not.toHaveBeenCalled();
  });

  it("leave no entry in the activity record when only saved progress was deleted", async () => {
    const [{ id: own }] = await db.insert(organization).values({ name: "Quiet" }).returning();
    const [a] = await db.insert(assessment).values({ orgId: own, name: "Q", status: "open", ongoing: true, closeAt: new Date(Date.now() + DAY) }).returning();
    const [q] = await db.insert(item).values({ assessmentId: a.id, type: "rating", text: "Q" }).returning();
    const [i] = await db.insert(invite).values({ assessmentId: a.id, email: "x@example.com", tokenHash: hashToken(newToken()), sentAt: new Date() }).returning();
    await db.insert(draftAnswer).values({ inviteId: i.id, itemId: q.id, rating: 2 });
    await changeAssessmentStatus(db, own, a.id, "close");
    expect(await cleanUpOrganization(db, own)).toMatchObject({ drafts: 1, invites: 0 });
    expect(await db.select().from(activity).where(eq(activity.organizationId, own))).toEqual([]);
    await db.delete(organization).where(eq(organization.id, own));
  });

  it("record a comment clean-up the same way whether or not a hidden comment was left", async () => {
    const entries = async (comment: string | null) => {
      const [{ id: own }] = await db.insert(organization).values({ name: "Hidden", retentionCommentMonths: 6 }).returning();
      const pulse = (await listTemplates(db, own)).find((t) => t.name === "Leaver survey")!;
      const id = (await createAssessment(db, own, pulse.id, "L"))!;
      await changeAssessmentStatus(db, own, id, "open");
      await answers(id, new Date(), 3, comment);
      await changeAssessmentStatus(db, own, id, "close");
      const counts = [];
      for (const days of [1, 40, 200, 201]) {
        await cleanUpOrganization(db, own, new Date(Date.now() + days * DAY));
        counts.push((await db.select().from(activity).where(eq(activity.organizationId, own))).length);
      }
      await db.delete(organization).where(eq(organization.id, own));
      return counts;
    };
    expect(await entries("something")).toEqual(await entries(null));
  });

  it("stay ongoing when saved as a template and passed on as a file", async () => {
    const id = await running();
    const saved = (await assessmentAsTemplate(db, org, id))!.template;
    expect(saved.content.ongoing).toBe(true);
    const file = parsePack(serializePack([{ ...saved, name: "Our leavers" }]));
    if (!file.ok) throw new Error(file.errors.join());
    const added = await addTemplates(db, org, file.templates);
    if (!added.ok) throw new Error(added.reason);
    expect(await getAssessment(db, org, (await createAssessment(db, org, added.ids[0], "Copy"))!)).toMatchObject({ ongoing: true });
  });

  it("can only be chosen on a draft, and clear groups already typed", async () => {
    const id = await draft("Engagement pulse");
    await addInvites(db, org, id, parsePeople("bo@example.com, Sales").people);
    expect(await setOngoing(db, org, id, true)).toBe("ok");
    expect((await listInvites(db, org, id))![0].group).toBeNull();
    expect(await setOngoing(db, org, id, false)).toBe("ok");
    await addCodes(db, org, id, 1);
    expect(await setOngoing(db, org, id, true)).toBe("has-codes");
    await changeAssessmentStatus(db, org, id, "open");
    expect(await setOngoing(db, org, id, true)).toBe("not-draft");
    expect(await setOngoing(db, crypto.randomUUID(), id, true)).toBe("not-found");
  });

  it("run again as ongoing", async () => {
    const id = await running();
    const again = await createRerun(db, org, id);
    if (!again.ok) throw new Error(again.reason);
    expect(await getAssessment(db, org, again.id)).toMatchObject({ ongoing: true, status: "draft", closeAt: null });
  });

  it("leave ordinary surveys as they were", async () => {
    const id = await draft("Engagement pulse");
    await changeAssessmentStatus(db, org, id, "open");
    await many(id, 2, new Date());
    expect(await getResults(db, org, id)).toMatchObject({ state: "locked", responses: 2 });
    expect((await getInviteCounts(db, org, id))!.responses).toBe(2);
    const [r] = await db.select().from(response).where(eq(response.assessmentId, id));
    expect(r.submittedOn).toBe(new Date().toISOString().slice(0, 10));
    expect(await db.select().from(answer).where(eq(answer.responseId, r.id))).not.toHaveLength(0);
  });
});
