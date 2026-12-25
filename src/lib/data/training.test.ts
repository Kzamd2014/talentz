/**
 * Training programs against a real Postgres (skipped without DATABASE_URL;
 * always runs in CI): org scoping, the same questions each time, and nothing
 * shown until each survey passes the floor on its own.
 */
import { and, asc, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { addSampleResponses, seededRandom } from "@/db/sample-org";
import { loadSampleTraining } from "@/db/sample-training";
import { answer, assessment, invite, item, organization } from "@/db/schema";
import { syncBundledTemplates } from "@/templates/sync";
import { changeAssessmentStatus, deleteAssessment } from "./assessments";
import { getAssessmentForBuilder } from "./builder";
import { practitionerEntry } from "./calendar";
import { addInvites } from "./invites";
import {
  createTraining,
  deleteTraining,
  getSurveyTraining,
  getTraining,
  getTrainingImpact,
  listDueSurveys,
  listTraining,
  setUpSurvey,
  updateTraining,
} from "./training";

const hasDb = Boolean(process.env.DATABASE_URL);
const input = { name: "Basics", goal: null, startsOn: "2027-01-10", endsOn: "2027-01-12", followUpDays: 60 };

describe.skipIf(!hasDb)("training programs (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  beforeAll(async () => {
    await syncBundledTemplates(db);
    [{ id: orgA }] = await db.insert(organization).values({ name: "Training A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Training B" }).returning();
  });
  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  const setUp = async (id: string, stage: Parameters<typeof setUpSurvey>[3]) => {
    const r = await setUpSurvey(db, orgA, id, stage);
    if (!r.ok) throw new Error(r.reason);
    return r.assessmentId;
  };
  const respond = (assessmentId: string, n: number, score: number) =>
    addSampleResponses(
      db,
      assessmentId,
      Array.from({ length: n }, () => null),
      new Proxy({}, { get: () => score }) as Record<string, number>,
      [["Secret comment"], ["Another secret"]],
      seededRandom(3),
    );
  const impact = async (id: string) => getTrainingImpact(db, orgA, (await getTraining(db, orgA, id))!);

  it("keeps organizations apart", async () => {
    const id = await createTraining(db, orgA, input);
    expect(await getTraining(db, orgB, id)).toBeNull();
    expect(await listTraining(db, orgB)).toEqual([]);
    expect(await updateTraining(db, orgB, id, { ...input, name: "Taken" })).toBe(false);
    expect(await setUpSurvey(db, orgB, id, "before")).toMatchObject({ ok: false });
    expect(await deleteTraining(db, orgB, id)).toBe(false);
    expect(await practitionerEntry(db, orgB, "training", id, "UTC")).toBeNull();
    expect(await practitionerEntry(db, orgA, "training", id, "UTC")).toMatchObject({ on: "2027-03-13", title: "Send the later survey: Basics" });
    const survey = await setUp(id, "before");
    expect(await getSurveyTraining(db, orgA, survey)).toEqual({ id, name: "Basics" });
    expect(await getSurveyTraining(db, orgB, survey)).toBeNull();
  });

  it("asks the same questions each time, without copying anyone", async () => {
    const id = await createTraining(db, orgA, input);
    const before = await setUp(id, "before");
    expect(await setUpSurvey(db, orgA, id, "before")).toMatchObject({ ok: false });
    expect(await setUpSurvey(db, orgA, id, "after")).toMatchObject({ ok: false, reason: expect.stringContaining("Open the “before” survey first") });
    await addInvites(db, orgA, before, [{ email: "ada@example.com", group: null, line: 1 }]);
    await changeAssessmentStatus(db, orgA, before, "open");
    const [after, later] = [await setUp(id, "after"), await setUp(id, "later")];
    const words = async (a: string, area: string) =>
      (await getAssessmentForBuilder(db, orgA, a))!.draft.competencies.find((c) => c.name === area)?.items.map((i) => i.text);
    expect(await words(after, "Confidence")).toEqual(await words(before, "Confidence"));
    expect(await words(later, "Using it at work")).toEqual(await words(before, "Using it at work"));
    expect(await words(after, "Using it at work")).toBeUndefined();
    expect(await db.select().from(invite).where(inArray(invite.assessmentId, [after, later]))).toEqual([]);
    // Not a rerun of each other, so no other page compares them.
    const rows = await db.select({ parent: assessment.parentAssessmentId }).from(assessment).where(inArray(assessment.id, [after, later]));
    expect(rows).toEqual([{ parent: null }, { parent: null }]);
  });

  it("two presses at once make one survey", async () => {
    const id = await createTraining(db, orgA, input);
    const made = await Promise.all([setUpSurvey(db, orgA, id, "before"), setUpSurvey(db, orgA, id, "before")]);
    expect(made.filter((r) => r.ok)).toHaveLength(1);
  });

  it("shows nothing for a survey with fewer than 5 answers, whatever the others have", async () => {
    const id = await createTraining(db, orgA, input);
    const before = await setUp(id, "before");
    await changeAssessmentStatus(db, orgA, before, "open");
    await respond(before, 6, 2);
    const [after, managers] = [await setUp(id, "after"), await setUp(id, "managers")];
    for (const a of [after, managers]) await changeAssessmentStatus(db, orgA, a, "open");
    await respond(after, 4, 5);
    await respond(managers, 4, 5);

    let got = await impact(id);
    expect(got.shown).toEqual(["before"]);
    expect(got.managers).toBeNull();
    expect(got.comparison.areas).toEqual([]);
    expect(got.comparison.once.map((o) => o.stage)).toEqual(["before", "before", "before", "before"]);

    await respond(after, 1, 5);
    got = await impact(id);
    expect(got.shown).toEqual(["before", "after"]);
    expect(got.comparison.areas.map((a) => a.name)).toEqual(["Knowing how", "Confidence", "Support to use it"]);
    expect(got.comparison.areas.every((a) => a.change > 0)).toBe(true);
    await respond(managers, 1, 5);
    expect((await impact(id)).managers).toHaveLength(2);
    // Combined figures only: no comments, groups, counts or ids.
    expect(JSON.stringify(got)).not.toMatch(/secret|response|group|rated|[0-9a-f]{8}-/i);
  });

  it("leaves a statement with 4 ratings out of both surveys, and holds an open survey still until 5 more answer", async () => {
    const id = await createTraining(db, orgA, input);
    const before = await setUp(id, "before");
    await changeAssessmentStatus(db, orgA, before, "open");
    await respond(before, 5, 2);
    // One person takes back a rating: 4 are left on the first statement.
    const [first] = await db.select({ id: item.id }).from(item).where(eq(item.assessmentId, before)).orderBy(asc(item.position)).limit(1);
    await db.update(answer).set({ rating: 2, dontKnow: false }).where(eq(answer.itemId, first.id));
    const [one] = await db.select({ id: answer.id }).from(answer).where(eq(answer.itemId, first.id)).limit(1);
    await db.update(answer).set({ rating: null, dontKnow: true }).where(eq(answer.id, one.id));
    const after = await setUp(id, "after");
    await changeAssessmentStatus(db, orgA, after, "open");
    await db.update(item).set({ allowDontKnow: false }).where(eq(item.assessmentId, after));
    await respond(after, 5, 3);
    await db.update(answer).set({ rating: 3, dontKnow: false }).where(
      inArray(answer.itemId, db.select({ id: item.id }).from(item).where(and(eq(item.assessmentId, after), eq(item.type, "rating")))),
    );
    const got = await impact(id);
    expect(got.comparison.areas.find((a) => a.name === "Knowing how")).toMatchObject({ leftOut: 1 });

    await respond(after, 4, 5);
    expect(await impact(id)).toEqual(got);
    await respond(after, 1, 5);
    // The sample answers include a few "Don't know"s; without them every statement has 5 more ratings.
    await db.update(answer).set({ rating: 5, dontKnow: false }).where(and(eq(answer.dontKnow, true), inArray(answer.itemId, db.select({ id: item.id }).from(item).where(eq(item.assessmentId, after)))));
    expect(await impact(id)).not.toEqual(got);
  });

  it("keeps the surveys when the program goes, and leaves a gap when a survey goes", async () => {
    const id = await createTraining(db, orgA, input);
    const before = await setUp(id, "before");
    expect(await deleteAssessment(db, orgA, before)).toBe(true);
    expect((await getTraining(db, orgA, id))!.surveys.before).toBeNull();
    const again = await setUp(id, "before");
    expect(await deleteTraining(db, orgA, id)).toBe(true);
    expect(await db.select({ id: assessment.id }).from(assessment).where(eq(assessment.id, again))).toHaveLength(1);
  });

  it("says which survey is due next, and stops after a while", async () => {
    const id = await createTraining(db, orgB, input);
    const due = async (on: string, ahead?: number) => (await listDueSurveys(db, orgB, on, ahead)).map((d) => [d.stage, d.dueOn]);
    expect(await due("2027-01-09")).toEqual([]);
    expect(await due("2027-01-10")).toEqual([["before", "2027-01-10"]]);
    expect(await due("2027-01-08", 7)).toEqual([["before", "2027-01-10"]]);
    expect(await due("2027-03-13")).toEqual([["later", "2027-03-13"]]);
    expect(await due("2027-12-01")).toEqual([]);
    const made = await setUpSurvey(db, orgB, id, "before");
    if (!made.ok) throw new Error(made.reason);
    await changeAssessmentStatus(db, orgB, made.assessmentId, "open");
    expect(await due("2027-01-11")).toEqual([]);
  });

  it("the sample program has something to show in every part of the page", async () => {
    const id = await loadSampleTraining(db, orgA);
    const got = await impact(id);
    expect(got.shown).toEqual(["before", "after", "later"]);
    expect(got.comparison.areas).toHaveLength(4);
    expect(got.comparison.once.map((o) => o.name)).toEqual(["The program itself"]);
    expect(got.managers).toHaveLength(2);
    expect(got.comparison.areas[0].change).toBeGreaterThan(0.8);
  });
});
