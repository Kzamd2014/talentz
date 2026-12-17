/**
 * Optional AI drafting: the 360 summary and 9-box next-step actions use the
 * bundled wording with no key or on failure, and the AI never receives a
 * name, email, note, placement history, rater group or comment. Database
 * tests skip without DATABASE_URL.
 */
import { asc, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { answer, item, organization, response, team, user } from "@/db/schema";
import type { AiClient } from "@/lib/ai/provider";
import { draft360Summary, suggestForNextStep } from "./ai-drafts";
import { changeAssessmentStatus } from "./assessments";
import { createPlan } from "./dev-plans";
import { list360Templates, start360 } from "./feedback";
import { createOrganizationForUser } from "./organizations";
import { addPerson } from "./people";
import { closeReview, createReview, savePlacement } from "./talent-reviews";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("AI drafts (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  const mail = (name: string) => `${name}-${run}@ai-drafts.test`;
  const userIds: string[] = [];
  const orgIds: string[] = [];

  afterAll(async () => {
    if (!hasDb) return;
    if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  async function org(tag: string) {
    const owner = crypto.randomUUID();
    await db.insert(user).values({ id: owner, name: "", email: mail(tag) });
    userIds.push(owner);
    const orgId = await createOrganizationForUser(db, owner, `Org ${tag}`);
    orgIds.push(orgId);
    const [t] = await db.insert(team).values({ orgId, name: "Ops" }).returning();
    const kim = await addPerson(db, orgId, { name: "Kimberly Okoro", email: mail(`kim-${tag}`), jobTitle: "Head of Kimberly's team", teamId: t.id });
    if (!kim.ok) throw new Error();
    return { orgId, teamId: t.id, kimId: kim.id };
  }

  it("summarizes a 360 from figures and theme names only, with Talentz's wording when there's no AI or it fails", async () => {
    const o = await org("summary");
    const set = (await list360Templates(db, o.orgId)).find((x) => x.name === "Leadership 360")!;
    const started = await start360(db, o.orgId, { personId: o.kimId, templateId: set.id });
    if (!started.ok) throw new Error();
    const id = started.id;
    expect(await draft360Summary(db, o.orgId, id)).toEqual({ ok: false, reason: "not-ready" });
    await changeAssessmentStatus(db, o.orgId, id, "open");
    const items = await db.select({ id: item.id, type: item.type }).from(item).where(eq(item.assessmentId, id)).orderBy(asc(item.position));
    for (let k = 0; k < 6; k++) {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag: "peer", submittedOn: "2026-12-17" }).returning();
      await db.insert(answer).values(
        items.map((i) => (i.type === "rating" ? { responseId: r.id, itemId: i.id, rating: 3 + (k % 2) } : { responseId: r.id, itemId: i.id, comment: `Kimberly is a secret comment ${k}` })),
      );
    }
    await changeAssessmentStatus(db, o.orgId, id, "close");

    const bundled = await draft360Summary(db, o.orgId, id);
    expect(bundled).toMatchObject({ ok: true, source: "bundled" });

    const completeJson = vi.fn<AiClient["completeJson"]>(async () => JSON.stringify({ paragraphs: ["Raters see real strength in listening."] }));
    expect(await draft360Summary(db, o.orgId, id, { client: { completeJson } })).toEqual({
      ok: true,
      source: "ai",
      paragraphs: ["Raters see real strength in listening."],
    });
    const sent = JSON.stringify(completeJson.mock.calls[0][0]);
    expect(sent).not.toMatch(/Kimberly|Okoro|ai-drafts\.test|secret comment|Peers|peer/i);

    const failing = vi.fn<AiClient["completeJson"]>(async () => "not json");
    const fallback = await draft360Summary(db, o.orgId, id, { client: { completeJson: failing } });
    expect(fallback).toMatchObject({ ok: true, source: "bundled", notice: expect.stringMatching(/Talentz's own wording/) });
    const slow = vi.fn<AiClient["completeJson"]>(() => new Promise(() => {}));
    expect(await draft360Summary(db, o.orgId, id, { client: { completeJson: slow }, timeoutMs: 50 })).toMatchObject({ source: "bundled" });

    const other = await org("summary-other");
    expect(await draft360Summary(db, other.orgId, id)).toEqual({ ok: false, reason: "not-found" });
  });

  /** A started Leadership 360 for Kim with the given raters' answers, left open or closed. */
  async function threeSixty(orgId: string, kimId: string, raters: { group: string; rating: number; comment?: string }[], close: boolean) {
    const set = (await list360Templates(db, orgId)).find((x) => x.name === "Leadership 360")!;
    const started = await start360(db, orgId, { personId: kimId, templateId: set.id });
    if (!started.ok) throw new Error();
    await changeAssessmentStatus(db, orgId, started.id, "open");
    const items = await db.select({ id: item.id, type: item.type }).from(item).where(eq(item.assessmentId, started.id)).orderBy(asc(item.position));
    for (const rater of raters) {
      const [r] = await db.insert(response).values({ assessmentId: started.id, groupTag: rater.group, submittedOn: "2026-12-17" }).returning();
      await db.insert(answer).values(
        items.flatMap((i): (typeof answer.$inferInsert)[] =>
          i.type === "rating" ? [{ responseId: r.id, itemId: i.id, rating: rater.rating }] : rater.comment ? [{ responseId: r.id, itemId: i.id, comment: rater.comment }] : [],
        ),
      );
    }
    if (close) await changeAssessmentStatus(db, orgId, started.id, "close");
    return started.id;
  }

  it("never asks the AI below the floor or while the 360 is open", async () => {
    const o = await org("floor");
    const completeJson = vi.fn<AiClient["completeJson"]>(async () => JSON.stringify({ paragraphs: ["x"] }));
    const four = await threeSixty(o.orgId, o.kimId, Array.from({ length: 4 }, () => ({ group: "peer", rating: 4 })), true);
    expect(await draft360Summary(db, o.orgId, four, { client: { completeJson } })).toEqual({ ok: false, reason: "not-ready" });
    const open = await threeSixty(o.orgId, o.kimId, Array.from({ length: 6 }, () => ({ group: "peer", rating: 4 })), false);
    expect(await draft360Summary(db, o.orgId, open, { client: { completeJson } })).toEqual({ ok: false, reason: "not-ready" });
    expect(completeJson).not.toHaveBeenCalled();
    const five = await threeSixty(o.orgId, o.kimId, Array.from({ length: 5 }, () => ({ group: "peer", rating: 4 })), true);
    expect(await draft360Summary(db, o.orgId, five, { client: { completeJson } })).toMatchObject({ ok: true, source: "ai" });
  });

  it("sends all-rater figures only, never a group's, and themes only with 5+ comments", async () => {
    const o = await org("groups");
    // 6 peers at 4, a manager at 1 and 2 direct reports at 2: all-rater average 3.2, no group figure.
    const raters = [
      ...Array.from({ length: 6 }, () => ({ group: "peer", rating: 4, comment: "Great at listening to the team" })),
      { group: "manager", rating: 1 },
      { group: "direct_report", rating: 2 },
      { group: "direct_report", rating: 2 },
    ];
    const id = await threeSixty(o.orgId, o.kimId, raters, true);
    const completeJson = vi.fn<AiClient["completeJson"]>(async () => JSON.stringify({ paragraphs: ["x"] }));
    await draft360Summary(db, o.orgId, id, { client: { completeJson } });
    const { prompt } = completeJson.mock.calls[0][0];
    expect(prompt).not.toMatch(/Manager|Direct reports|Peers|Other raters|listening to the team/i);
    expect(prompt).not.toMatch(/\b(4\.0|1\.0|2\.0)\b/);
    expect(prompt).toMatch(/3\.2/);

    const few = await threeSixty(o.orgId, o.kimId, Array.from({ length: 5 }, (_, k) => ({ group: "peer", rating: 4, comment: k < 4 ? "Great at listening to the team" : undefined })), true);
    const fewJson = vi.fn<AiClient["completeJson"]>(async () => JSON.stringify({ paragraphs: ["x"] }));
    await draft360Summary(db, o.orgId, few, { client: { completeJson: fewJson } });
    expect(fewJson.mock.calls[0][0].prompt).toMatch(/Comment themes: none/);
  });

  it("suggests actions for a 9-box next step from the step sentence only", async () => {
    const o = await org("steps");
    const first = await createReview(db, o.orgId, { name: "H1", reviewOn: "2026-06-01", teamIds: [o.teamId], fromReviewId: null });
    if (!first.ok) throw new Error();
    await savePlacement(db, o.orgId, first.id, o.kimId, { performance: "low", potential: "low", note: "Secret history note" });
    await closeReview(db, o.orgId, first.id);
    const review = await createReview(db, o.orgId, { name: "H2", reviewOn: "2026-12-01", teamIds: [o.teamId], fromReviewId: first.id });
    if (!review.ok) throw new Error();
    await savePlacement(db, o.orgId, review.id, o.kimId, { performance: "medium", potential: "high", note: "Secret placement note" });
    const planId = (await createPlan(db, o.orgId, o.kimId, { title: "Plan", reviewOn: null }))!;

    const step = "Focus development on the one or two gaps that hold their results back.";
    expect(await suggestForNextStep(db, o.orgId, planId, review.id)).toEqual({ ok: true, source: "bundled", step, actions: [{ text: step, kind: "on_the_job" }] });

    const completeJson = vi.fn<AiClient["completeJson"]>(async () => JSON.stringify({ actions: [{ text: "Pick one gap with your manager", kind: "with_others" }] }));
    expect(await suggestForNextStep(db, o.orgId, planId, review.id, { client: { completeJson } })).toMatchObject({
      source: "ai",
      actions: [{ text: "Pick one gap with your manager", kind: "with_others" }],
    });
    const { prompt, system } = completeJson.mock.calls[0][0];
    expect(prompt).toBe(`Next step: ${step}`);
    expect(`${prompt} ${system}`).not.toMatch(/Kimberly|Okoro|Secret|H1|H2|Growing fast|medium|high potential|Head of/i);

    const other = await org("steps-other");
    expect(await suggestForNextStep(db, other.orgId, planId, review.id)).toEqual({ ok: false, reason: "not-found" });
    // A plan in one org with a review from another, or a review the plan's person isn't in.
    const otherPlan = (await createPlan(db, other.orgId, other.kimId, { title: "Plan", reviewOn: null }))!;
    expect(await suggestForNextStep(db, other.orgId, otherPlan, review.id)).toEqual({ ok: false, reason: "not-found" });
    const unplaced = await addPerson(db, o.orgId, { name: "Uma Unplaced", email: mail("uma"), jobTitle: "", teamId: o.teamId });
    if (!unplaced.ok) throw new Error();
    const umaPlan = (await createPlan(db, o.orgId, unplaced.id, { title: "Plan", reviewOn: null }))!;
    expect(await suggestForNextStep(db, o.orgId, umaPlan, review.id)).toEqual({ ok: false, reason: "not-found" });
  });
});
