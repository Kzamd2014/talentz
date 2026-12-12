/**
 * Results and the anonymity floor against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, item, organization, response } from "@/db/schema";
import { createAssessment, listTemplates } from "./builder";
import { changeAssessmentStatus, setCloseDate } from "./assessments";
import { getResults } from "./results";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("results and the anonymity floor (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Results A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Results B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function newAssessment() {
    const pulse = (await listTemplates(db, orgA)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgA, pulse.id, "Results test"))!;
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    return { id, items };
  }

  /** Add a submitted response that rates every statement `rating` and leaves a comment. */
  async function addResponse(assessmentId: string, items: (typeof item.$inferSelect)[], rating: number, groupTag: string | null) {
    const [r] = await db.insert(response).values({ assessmentId, groupTag, submittedOn: "2026-12-12" }).returning();
    await db.insert(answer).values(
      items.map((i) =>
        i.type === "rating"
          ? { responseId: r.id, itemId: i.id, rating, dontKnow: false, comment: null }
          : { responseId: r.id, itemId: i.id, rating: null, dontKnow: false, comment: `Secret note ${rating}-${groupTag}` },
      ),
    );
  }

  it("returns only the count below 5 responses, overall and for every group", async () => {
    const { id, items } = await newAssessment();
    for (const [rating, group] of [[5, "Ops"], [4, "Ops"], [2, "Sales"], [1, null]] as const) {
      await addResponse(id, items, rating, group);
    }
    const results = await getResults(db, orgA, id);
    expect(results).toEqual({ state: "locked", name: "Results test", responses: 4, needed: 5 });
    // Nothing else leaks: no scores, comments, group names or statements.
    const json = JSON.stringify(results);
    for (const leak of ["Secret", "Ops", "Sales", "mean", items[0].text]) expect(json).not.toContain(leak);
  });

  it("shows results at 5, and withholds a small group even when the total passes", async () => {
    const { id, items } = await newAssessment();
    // Ops 5, Sales 2, Fin 3: total 10. Ops can show; Sales and Fin can't.
    for (let n = 0; n < 5; n++) await addResponse(id, items, 4, "Ops");
    for (let n = 0; n < 2; n++) await addResponse(id, items, 1, "Sales");
    for (let n = 0; n < 3; n++) await addResponse(id, items, 2, "Fin");

    const results = await getResults(db, orgA, id);
    if (results.state !== "ready") throw new Error(`expected ready, got ${results.state}`);
    expect(results.responses).toBe(10);
    expect(results.sectionLabel).toBe("theme");
    // Overall: 5 x 4, 2 x 1, 3 x 2 per statement = 28 / 10 = 2.8.
    expect(results.scores.overall.mean).toBe(2.8);
    expect(results.scores.competencies.every((c) => c.mean === 2.8)).toBe(true);

    expect(results.groups).toEqual([
      { name: "Fin", shown: false },
      expect.objectContaining({ name: "Ops", shown: true }),
      { name: "Sales", shown: false },
    ]);
    const ops = results.groups.find((g) => g.name === "Ops")!;
    expect(ops.shown && ops.scores.overall.mean).toBe(4);
    // Withheld groups carry nothing but their name.
    expect(JSON.stringify(results.groups.filter((g) => !g.shown))).not.toMatch(/mean|scores|Secret/);

    // Comments come only with the overall results, never per group.
    expect(results.comments.length).toBe(10 * items.filter((i) => i.type === "comment").length);
    // Themes come from the same comments, and never carry a group.
    expect(results.themes.reduce((n, t) => n + t.count, 0)).toBe(results.comments.length);
    expect(JSON.stringify(results.themes)).not.toMatch(/groupTag/);
    expect(JSON.stringify(results.groups)).not.toContain("Secret");
  });

  it("hides a statement with fewer than 5 ratings even when 5 people responded", async () => {
    const { id, items } = await newAssessment();
    const rated = items.filter((i) => i.type === "rating");
    const [quiet, ...others] = rated;
    // Five responses. Everyone rates every statement 4, except the first
    // statement: four say "Don't know" and one rates it 1.
    for (let n = 0; n < 5; n++) {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag: null, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values([
        n === 0
          ? { responseId: r.id, itemId: quiet.id, rating: 1, dontKnow: false, comment: null }
          : { responseId: r.id, itemId: quiet.id, rating: null, dontKnow: true, comment: null },
        ...others.map((i) => ({ responseId: r.id, itemId: i.id, rating: 4, dontKnow: false, comment: null })),
      ]);
    }
    const results = await getResults(db, orgA, id);
    if (results.state !== "ready") throw new Error("expected ready");
    const hidden = results.scores.competencies.flatMap((c) => c.items).find((s) => s.itemId === quiet.id)!;
    expect(hidden).toMatchObject({ suppressed: true, mean: null, rated: 1, dontKnow: 4 });
    expect(hidden.distribution).toEqual([0, 0, 0, 0, 0]);
    // Left out of the overall score, which comes from the other statements only.
    expect(results.scores.overall.mean).toBe(4);
  });

  it("withholds a passing group when the rest could be worked out by subtraction", async () => {
    const { id, items } = await newAssessment();
    for (let n = 0; n < 6; n++) await addResponse(id, items, 4, "Ops");
    await addResponse(id, items, 1, "Sales");
    const results = await getResults(db, orgA, id);
    if (results.state !== "ready") throw new Error("expected ready");
    expect(results.groups).toEqual([
      { name: "Ops", shown: false },
      { name: "Sales", shown: false },
    ]);
  });

  it("never returns another organization's results", async () => {
    const { id, items } = await newAssessment();
    for (let n = 0; n < 5; n++) await addResponse(id, items, 3, null);
    expect(await getResults(db, orgB, id)).toEqual({ state: "not-found" });
    expect((await getResults(db, orgA, id)).state).toBe("ready");
  });
  it("freezes results when an assessment closes, until it is reopened", async () => {
    const { id, items } = await newAssessment();
    expect(await changeAssessmentStatus(db, orgA, id, "open")).toBe("ok");
    for (let n = 0; n < 5; n++) await addResponse(id, items, 4, null);
    const live = await getResults(db, orgA, id);
    expect(live.state === "ready" && live.frozenAt).toBeUndefined();

    expect(await changeAssessmentStatus(db, orgA, id, "close")).toBe("ok");
    const frozen = await getResults(db, orgA, id);
    if (frozen.state !== "ready") throw new Error("expected ready");
    expect(frozen.frozenAt).toBeTruthy();
    expect(frozen.scores.overall.mean).toBe(4);

    // A late change (here written straight to the database) doesn't move the report.
    await addResponse(id, items, 1, null);
    await db.update(item).set({ text: "Changed later" }).where(eq(item.id, items[0].id));
    const still = await getResults(db, orgA, id);
    expect(still).toEqual(frozen);
    // Renaming is fine: the name is the practitioner's label, not a result.
    await db.update(assessment).set({ name: "Renamed" }).where(eq(assessment.id, id));
    expect((await getResults(db, orgA, id)).state === "ready" && (await getResults(db, orgA, id))).toMatchObject({ name: "Renamed", responses: 5 });
    // Another organization still sees nothing.
    expect(await getResults(db, orgB, id)).toEqual({ state: "not-found" });

    // Reopening is the only way to change them.
    expect(await changeAssessmentStatus(db, orgA, id, "reopen")).toBe("ok");
    const reopened = await getResults(db, orgA, id);
    if (reopened.state !== "ready") throw new Error("expected ready");
    expect(reopened.frozenAt).toBeUndefined();
    expect(reopened.responses).toBe(6);
    const [row] = await db.select().from(assessment).where(eq(assessment.id, id));
    expect(row.frozenResults).toBeNull();
    expect(row.resultsFrozenAt).toBeNull();
  });

  it("freezes when the close date passes, from that date, and a new close date unfreezes", async () => {
    const { id, items } = await newAssessment();
    await changeAssessmentStatus(db, orgA, id, "open");
    for (let n = 0; n < 4; n++) await addResponse(id, items, 3, null);
    const passed = new Date("2026-12-01T23:59:59.000Z");
    await db.update(assessment).set({ closeAt: passed }).where(eq(assessment.id, id));

    // Below the floor, the frozen result is still only the count.
    const frozen = await getResults(db, orgA, id);
    expect(frozen).toEqual({ state: "locked", name: "Results test", responses: 4, needed: 5, frozenAt: passed.toISOString() });
    await addResponse(id, items, 3, null);
    expect(await getResults(db, orgA, id)).toEqual(frozen);

    await setCloseDate(db, orgA, id, new Date(Date.now() + 86_400_000));
    const open = await getResults(db, orgA, id);
    expect(open.state).toBe("ready");
    expect(open.state === "ready" && open.frozenAt).toBeUndefined();
  });

  it("takes a new snapshot when an old one has a different version", async () => {
    const { id, items } = await newAssessment();
    await changeAssessmentStatus(db, orgA, id, "open");
    for (let n = 0; n < 5; n++) await addResponse(id, items, 2, null);
    await changeAssessmentStatus(db, orgA, id, "close");
    const first = await getResults(db, orgA, id);
    await db.update(assessment).set({ frozenResults: { version: 0, results: { state: "old" } } }).where(eq(assessment.id, id));
    const again = await getResults(db, orgA, id);
    expect(again).toEqual(first);
  });
});
