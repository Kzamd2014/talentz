/**
 * Recommend scores and choice questions from the builder to the report,
 * against a real Postgres (skipped without DATABASE_URL; always runs in CI).
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, draftAnswer, invite, item, organization, person, response } from "@/db/schema";
import { newToken, hashToken } from "@/lib/invites/token";
import { parsePack, serializePack } from "@/lib/packs/format";
import { changeAssessmentStatus } from "./assessments";
import { createAssessment, getAssessmentForBuilder, listTemplates, saveDraft } from "./builder";
import { createRerun, getComparison } from "./reruns";
import { getResults, type Results } from "./results";
import { createShare, getSharedReport } from "./shares";
import { getResultsDeck } from "./slides";
import { getDraftAnswers, getSurveySections, saveProgress, submitResponse } from "./survey";
import { assessmentAsTemplate } from "./template-library";
import { addTranslation, getSurveyLanguages, offeredVersions, saveTranslation } from "./translations";

const hasDb = Boolean(process.env.DATABASE_URL);
const HOW = "How likely are you to stay?";
const WHICH = "What would help most?";
const OPTIONS = ["Time", "Tools", "Training"];

describe.skipIf(!hasDb)("recommend and choice questions (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let org = "";

  beforeAll(async () => {
    [{ id: org }] = await db.insert(organization).values({ name: "Extras" }).returning();
  });
  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(eq(organization.id, org));
    await client.end();
  });

  /** A survey with one statement and both kinds of question. */
  async function survey(ongoing = false) {
    const id = (await createAssessment(db, org, null, "Extras test"))!;
    expect(
      await saveDraft(db, org, id, {
        name: "Extras test",
        competencies: [{ id: randomUUID(), name: "Support", description: "", targetLevel: null, items: [{ id: randomUUID(), text: "I get help.", allowDontKnow: true }] }],
        extraQuestions: [
          { id: randomUUID(), type: "recommend", text: HOW, options: [] },
          { id: randomUUID(), type: "choice", text: WHICH, options: OPTIONS },
        ],
        commentQuestions: [{ id: randomUUID(), text: "Anything else?" }],
      }),
    ).toBe("saved");
    if (ongoing) await db.update(assessment).set({ ongoing: true }).where(eq(assessment.id, id));
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    const idOf = (type: string) => items.find((i) => i.type === type)!.id;
    return { id, rating: idOf("rating"), recommend: idOf("recommend"), choice: idOf("choice") };
  }
  type Survey = Awaited<ReturnType<typeof survey>>;

  /** Submitted answers, as [score, option]; null for "Prefer not to say". */
  async function add(s: Survey, answers: [number | null, number | null][], submittedOn = "2026-12-12") {
    for (const [score, option] of answers) {
      const [r] = await db.insert(response).values({ assessmentId: s.id, groupTag: "Ops", submittedOn }).returning();
      await db.insert(answer).values([
        { responseId: r.id, itemId: s.rating, rating: 4 },
        { responseId: r.id, itemId: s.recommend, choice: score, dontKnow: score === null },
        { responseId: r.id, itemId: s.choice, choice: option, dontKnow: option === null },
      ]);
    }
  }
  const times = (n: number, a: [number | null, number | null]) => Array.from({ length: n }, () => a);
  const ready = (r: Results) => {
    if (r.state !== "ready") throw new Error(r.state);
    return r;
  };

  async function link(s: Survey) {
    const token = newToken();
    const [{ id }] = await db.insert(invite).values({ assessmentId: s.id, email: `${randomUUID()}@example.test`, tokenHash: hashToken(token), sentAt: new Date() }).returning();
    return { token, inviteId: id };
  }

  it("asks them after the statements, saves progress, and won't send without them", async () => {
    const s = await survey();
    const sections = await getSurveySections(db, s.id);
    expect(sections.map((x) => [x.name, x.more, x.items.map((i) => i.type)])).toEqual([
      ["Support", undefined, ["rating"]],
      [null, true, ["recommend", "choice"]],
      [null, undefined, ["comment"]],
    ]);
    const { token, inviteId } = await link(s);
    const answers = { [s.rating]: { rating: 4 }, [s.recommend]: { choice: 0 }, [s.choice]: { choice: 7 } };
    expect(await saveProgress(db, token, answers)).toBe("saved");
    // An option that doesn't exist is dropped; a score of 0 is an answer.
    expect(await getDraftAnswers(db, inviteId)).toMatchObject({ [s.recommend]: { choice: 0 } });
    expect(await submitResponse(db, token, answers)).toEqual({ ok: false, reason: "missing", missing: [s.choice] });
    expect(await submitResponse(db, token, { ...answers, [s.choice]: { dontKnow: true } })).toEqual({ ok: true });
    expect(await db.select().from(draftAnswer).where(eq(draftAnswer.inviteId, inviteId))).toEqual([]);
    const stored = await db.select().from(answer).innerJoin(response, eq(response.id, answer.responseId)).where(eq(response.assessmentId, s.id));
    expect(stored.find((r) => r.answer.itemId === s.recommend)?.answer.choice).toBe(0);
    expect(stored.find((r) => r.answer.itemId === s.choice)?.answer).toMatchObject({ choice: null, dontKnow: true });
  });

  it("shows nothing until the survey closes, then only what is safe, and never in a group", async () => {
    const s = await survey();
    await add(s, [...times(10, [10, 0]), ...times(5, [7, 1]), ...times(5, [2, 1]), ...times(2, [2, 2]), ...times(3, [7, null])]);
    const open = ready(await getResults(db, org, s.id));
    expect(open.extras).toEqual([
      { id: s.recommend, type: "recommend", text: HOW, state: "waiting" },
      { id: s.choice, type: "choice", text: WHICH, state: "waiting" },
    ]);
    await changeAssessmentStatus(db, org, s.id, "close");
    const closed = ready(await getResults(db, org, s.id));
    expect(closed.extras).toEqual([
      { id: s.recommend, type: "recommend", text: HOW, state: "ready", from: 25, score: 12, bands: { high: 10, middle: 8, low: 7 } },
      { id: s.choice, type: "choice", text: WHICH, state: "ready", from: 25, options: [{ label: "Time", count: 10 }, { label: "Tools", count: 10 }, { label: "Training", count: null }] },
    ]);
    // They change no score, and no group's figures mention them.
    expect(closed.scores.overall).toMatchObject({ mean: 4, rated: 25, dontKnow: 0 });
    expect(JSON.stringify(closed.groups)).not.toContain(s.recommend);
    // Which responses were counted stays on the server.
    expect(closed).not.toHaveProperty("seen");
    expect(JSON.stringify(closed)).not.toContain('"read"');
  });

  it("counts each person once: after a reopening, only 20 or more new people get figures, of their own", async () => {
    const s = await survey();
    await add(s, [...times(10, [10, 0]), ...times(5, [7, 1]), ...times(5, [2, 1])]);
    await changeAssessmentStatus(db, org, s.id, "close");
    const first = ready(await getResults(db, org, s.id)).extras;
    await changeAssessmentStatus(db, org, s.id, "reopen");
    await add(s, times(12, [0, 2]));
    expect(ready(await getResults(db, org, s.id)).extras).toEqual(first);
    await changeAssessmentStatus(db, org, s.id, "close");
    const second = ready(await getResults(db, org, s.id));
    expect(second.responses).toBe(32);
    expect(second.extras).toEqual(first);
    await changeAssessmentStatus(db, org, s.id, "reopen");
    await add(s, times(8, [9, 0]));
    await changeAssessmentStatus(db, org, s.id, "close");
    expect(ready(await getResults(db, org, s.id)).extras).toMatchObject([
      { from: 20, score: -20, bands: { high: 8, middle: 0, low: 12 } },
      { from: 20, options: [{ count: 8 }, { count: 0 }, { count: 12 }] },
    ]);
  });

  it("count every 20 people in a survey that stays open, from quarters that have ended", async () => {
    const s = await survey(true);
    await add(s, times(12, [9, 0]), "2026-07-01");
    const now = new Date("2026-11-10T12:00:00Z");
    expect(ready(await getResults(db, org, s.id, now)).extras).toMatchObject([{ state: "collecting" }, { state: "collecting" }]);
    await add(s, times(8, [0, 1]), "2026-10-01");
    expect(ready(await getResults(db, org, s.id, now)).extras).toMatchObject([{ state: "collecting" }, { state: "collecting" }]);
    const later = new Date("2027-01-10T12:00:00Z");
    const shown = [{ from: 20, score: 20 }, { from: 20, options: [{ count: 12 }, { count: 8 }, { count: 0 }] }];
    expect(ready(await getResults(db, org, s.id, later)).extras).toMatchObject(shown);
    // Seven more: the scores move on, these don't, even at the close.
    await add(s, times(7, [0, 1]), "2027-01-01");
    const end = new Date("2027-04-10T12:00:00Z");
    expect(ready(await getResults(db, org, s.id, end))).toMatchObject({ responses: 27, extras: shown });
    await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, s.id));
    expect(ready(await getResults(db, org, s.id, end)).extras).toMatchObject(shown);
  });

  it("reach leaders by link and in slides, with the same figures", async () => {
    const s = await survey();
    await add(s, [...times(10, [10, 0]), ...times(5, [7, 1]), ...times(5, [2, 1])]);
    const share = await createShare(db, org, null, s.id, { label: "Board", days: 30 });
    if (!share.ok) throw new Error(share.reason);
    const before = await getSharedReport(db, share.token);
    expect(before).toMatchObject({ state: "ready", extras: [{ state: "waiting" }, { state: "waiting" }] });
    // Too few new answers for a new version of the link's other figures.
    await changeAssessmentStatus(db, org, s.id, "close");
    expect(await getSharedReport(db, share.token)).toMatchObject({ extras: [{ score: 25 }, { options: [{ count: 10 }, { count: 10 }, { count: 0 }] }] });
    expect((await getResultsDeck(db, org, "Extras", s.id))?.file.length).toBeGreaterThan(1000);
  });

  it("are copied to the next round with their translations, which shows the earlier score", async () => {
    const s = await survey();
    await add(s, [...times(10, [10, 0]), ...times(10, [2, 1])]);
    expect(await addTranslation(db, org, s.id, "es")).toBe("ok");
    const rows = (await getSurveyLanguages(db, org, s.id))!.translations[0].rows;
    expect(rows.filter((r) => r.kind === "choice").map((r) => r.text)).toEqual(OPTIONS);
    const words = Object.fromEntries(rows.map((r) => [r.key, `es ${r.text}`]));
    expect(await saveTranslation(db, org, s.id, "es", words, true)).toEqual({ ok: true });
    await changeAssessmentStatus(db, org, s.id, "close");

    const next = await createRerun(db, org, s.id);
    if (!next.ok) throw new Error(next.reason);
    const versions = await offeredVersions(db, next.id, await getSurveySections(db, next.id));
    expect(versions.map((v) => v.sections.find((x) => x.more)?.items.map((i) => [i.text, i.options]))).toEqual([
      [[HOW, undefined], [WHICH, OPTIONS]],
      [[`es ${HOW}`, undefined], [`es ${WHICH}`, OPTIONS.map((o) => `es ${o}`)]],
    ]);
    const items = await db.select().from(item).where(eq(item.assessmentId, next.id));
    const idOf = (type: string) => items.find((i) => i.type === type)!.id;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, next.id));
    await add({ id: next.id, rating: idOf("rating"), recommend: idOf("recommend"), choice: idOf("choice") }, times(5, [10, 0]));
    expect(await getComparison(db, org, next.id)).toMatchObject({ state: "ready", recommend: { [HOW]: 0 } });
  });

  it("go into templates and files, and never into a 360", async () => {
    const s = await survey();
    const made = await assessmentAsTemplate(db, org, s.id);
    const parsed = parsePack(serializePack([made!.template]));
    if (!parsed.ok) throw new Error(parsed.errors.join());
    expect(parsed.templates[0].content.extraQuestions).toEqual([{ type: "recommend", text: HOW }, { type: "choice", text: WHICH, options: OPTIONS }]);
    expect(parsePack(serializePack([{ ...made!.template, content: { ...made!.template.content, audience: "360" } }]))).toMatchObject({ ok: false });

    const [who] = await db.insert(person).values({ orgId: org, name: "Pat Example", email: "pat@example.test", code: "P-EXTRA" }).returning();
    const set = (await listTemplates(db, org)).find((t) => t.audience === "360")!;
    const id = (await createAssessment(db, org, set.id, "360", { subjectPersonId: who.id }))!;
    const { draft } = (await getAssessmentForBuilder(db, org, id))!;
    expect(await saveDraft(db, org, id, { ...draft, extraQuestions: [{ id: randomUUID(), type: "recommend", text: HOW, options: [] }] })).toBe("not-for-360");
  });
});
