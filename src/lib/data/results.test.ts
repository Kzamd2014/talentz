/**
 * Results and the anonymity floor against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, invite, item, organization, response } from "@/db/schema";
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

  it("names every invited group as hidden, so the list doesn't show whether anyone in a small group answered", async () => {
    const { id, items } = await newAssessment();
    await db.insert(invite).values(
      ["Ops", "Legal", "Board", null].map((groupTag, n) => ({ assessmentId: id, email: `g${n}@acme.test`, groupTag, tokenHash: `${id}-${n}`, sentAt: new Date() })),
    );
    for (let n = 0; n < 5; n++) await addResponse(id, items, 4, "Ops");
    for (let n = 0; n < 5; n++) await addResponse(id, items, 3, null);
    // Before and after Legal's one person answers, the list reads the same.
    const names = async () => {
      const results = await getResults(db, orgA, id);
      return results.state === "ready" ? results.groups.map((g) => [g.name, g.shown]) : null;
    };
    const expected = [["Board", false], ["Legal", false], ["Ops", true]];
    expect(await names()).toEqual(expected);
    await addResponse(id, items, 1, "Legal");
    for (let n = 0; n < 4; n++) await addResponse(id, items, 3, null);
    expect(await names()).toEqual(expected);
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

  it("leaves a statement out of a group's figures when it could be worked out by subtraction", async () => {
    const { id, items } = await newAssessment();
    // Ops 10, Sales 5: both shown. On the first statement only 5 Ops and 1 Sales person rated; the rest chose Don't know.
    const target = items.find((i) => i.type === "rating")!;
    for (let n = 0; n < 15; n++) {
      const group = n < 10 ? "Ops" : "Sales";
      const rates = group === "Ops" ? n < 5 : n === 10;
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag: group, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values(
        items
          .filter((i) => i.type === "rating")
          .map((i) =>
            i.id === target.id && !rates
              ? { responseId: r.id, itemId: i.id, rating: null, dontKnow: true, comment: null }
              : { responseId: r.id, itemId: i.id, rating: i.id === target.id && group === "Sales" ? 5 : 4, dontKnow: false, comment: null },
          ),
      );
    }
    const results = await getResults(db, orgA, id);
    if (results.state !== "ready") throw new Error("expected ready");
    // Everyone: 6 ratings on the statement, so it shows overall.
    const everyone = results.scores.competencies.flatMap((c) => c.items).find((i) => i.itemId === target.id)!;
    expect(everyone).toMatchObject({ rated: 6, suppressed: false });
    // In both groups it is left out, so no group figure rests on it.
    for (const g of results.groups) {
      if (!g.shown) throw new Error(`expected ${g.name} shown`);
      const item = g.scores.competencies.flatMap((c) => c.items).find((i) => i.itemId === target.id)!;
      expect(item).toMatchObject({ suppressed: true, mean: null });
    }
  });

  it("moves an open survey's figures on only in steps of 5 new responses, so one new answer can't be read", async () => {
    const { id, items } = await newAssessment();
    await changeAssessmentStatus(db, orgA, id, "open");
    for (let n = 0; n < 5; n++) await addResponse(id, items, 4, "Ops");
    const first = await getResults(db, orgA, id);
    if (first.state !== "ready") throw new Error("expected ready");
    expect(first.frozenAt).toBeUndefined();
    expect(first.scores.overall.mean).toBe(4);

    // One more person answers with a very different rating: the page before
    // and after is identical apart from saying one response is waiting.
    await addResponse(id, items, 1, "Ops");
    const after = await getResults(db, orgA, id);
    if (after.state !== "ready") throw new Error("expected ready");
    const { behind, ...figures } = after;
    expect(behind).toBe(1);
    expect(figures).toEqual(first);
    expect(JSON.stringify(after)).not.toContain("Secret note 1-");

    // Up to 4 new answers still change nothing.
    for (let n = 0; n < 3; n++) await addResponse(id, items, 1, "Ops");
    const four = await getResults(db, orgA, id);
    if (four.state !== "ready") throw new Error("expected ready");
    expect(four).toMatchObject({ responses: 5, behind: 4 });
    expect(four.scores).toEqual(first.scores);

    // The 5th new answer moves the figures on, with every response in them.
    await addResponse(id, items, 1, "Ops");
    const ten = await getResults(db, orgA, id);
    if (ten.state !== "ready") throw new Error("expected ready");
    expect(ten.responses).toBe(10);
    expect(ten.behind).toBeUndefined();
    expect(ten.scores.overall.mean).toBe(2.5);

    // Closing freezes what was last shown unless it can safely move on: 1 more is held back.
    await addResponse(id, items, 5, "Ops");
    await changeAssessmentStatus(db, orgA, id, "close");
    const closed = await getResults(db, orgA, id);
    if (closed.state !== "ready") throw new Error("expected ready");
    expect(closed.frozenAt).toBeDefined();
    expect(closed).toMatchObject({ responses: 10, behind: 1 });
    expect(closed.scores).toEqual(ten.scores);
  });

  it("holds an open survey's figures when 5 new responses would move a shown group by only 1 to 4", async () => {
    const { id, items } = await newAssessment();
    await changeAssessmentStatus(db, orgA, id, "open");
    for (let n = 0; n < 5; n++) await addResponse(id, items, 4, "Ops");
    for (let n = 0; n < 5; n++) await addResponse(id, items, 2, "Sales");
    const first = await getResults(db, orgA, id);
    if (first.state !== "ready") throw new Error("expected ready");
    expect(first.groups.filter((g) => g.shown)).toHaveLength(2);

    // 5 new: 1 in Ops, 4 in Sales. The total moved by 5 but Ops only by 1.
    await addResponse(id, items, 1, "Ops");
    for (let n = 0; n < 4; n++) await addResponse(id, items, 5, "Sales");
    const after = await getResults(db, orgA, id);
    if (after.state !== "ready") throw new Error("expected ready");
    expect(after).toMatchObject({ responses: 10, behind: 5 });
    expect(after.groups).toEqual(first.groups);
  });

  it("holds an open survey's group that was shown, hidden, then shown again, even though the other figures move on", async () => {
    const { id, items } = await newAssessment();
    await changeAssessmentStatus(db, orgA, id, "open");
    for (let n = 0; n < 5; n++) await addResponse(id, items, 4, "Ops");
    for (let n = 0; n < 6; n++) await addResponse(id, items, 2, "Sales");
    const first = await getResults(db, orgA, id);
    if (first.state !== "ready") throw new Error("expected ready");
    expect(first.groups.filter((g) => g.shown).map((g) => g.name)).toEqual(["Ops", "Sales"]);

    // 1 Ops and 4 untagged: Ops (now 6) is withheld so the 4 can't be worked out.
    await addResponse(id, items, 1, "Ops");
    for (let n = 0; n < 4; n++) await addResponse(id, items, 3, null);
    const second = await getResults(db, orgA, id);
    if (second.state !== "ready") throw new Error("expected ready");
    expect(second.responses).toBe(16);
    expect(second.groups.filter((g) => g.shown).map((g) => g.name)).toEqual(["Sales"]);

    // 5 more untagged would show Ops again at 6: one more than anyone saw. It stays withheld.
    for (let n = 0; n < 5; n++) await addResponse(id, items, 3, null);
    const third = await getResults(db, orgA, id);
    if (third.state !== "ready") throw new Error("expected ready");
    expect(third.responses).toBe(21);
    expect(third.groups.filter((g) => g.shown).map((g) => g.name)).toEqual(["Sales"]);
  });

  it("holds an open survey's figures when 5 new responses move one statement's ratings by only 1 to 4", async () => {
    const { id, items } = await newAssessment();
    await changeAssessmentStatus(db, orgA, id, "open");
    for (let n = 0; n < 5; n++) await addResponse(id, items, 4, null);
    const first = await getResults(db, orgA, id);
    if (first.state !== "ready") throw new Error("expected ready");
    // 5 new responses, 4 of them "Don't know" on the first statement: it moves by 1 rating.
    const target = items.find((i) => i.type === "rating")!;
    for (let n = 0; n < 5; n++) {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag: null, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values(
        items.map((i) =>
          i.id === target.id && n < 4
            ? { responseId: r.id, itemId: i.id, rating: null, dontKnow: true, comment: null }
            : { responseId: r.id, itemId: i.id, rating: i.type === "rating" ? 1 : null, dontKnow: false, comment: null },
        ),
      );
    }
    const after = await getResults(db, orgA, id);
    if (after.state !== "ready") throw new Error("expected ready");
    expect(after).toMatchObject({ responses: 5, behind: 5 });
    expect(after.scores).toEqual(first.scores);
  });

  /** Responses that rate every statement the same, or "Don't know" on the first one. */
  async function addMany(assessmentId: string, items: (typeof item.$inferSelect)[], n: number, groupTag: string, rating: number, skipFirst = false) {
    const ratings = items.filter((i) => i.type === "rating");
    const people = await db.insert(response).values(Array.from({ length: n }, () => ({ assessmentId, groupTag, submittedOn: "2026-12-12" }))).returning();
    await db.insert(answer).values(
      people.flatMap((r) => ratings.map((i, k) => (skipFirst && k === 0 ? { responseId: r.id, itemId: i.id, rating: null, dontKnow: true } : { responseId: r.id, itemId: i.id, rating, dontKnow: false }))),
    );
  }
  const shownNames = (r: Awaited<ReturnType<typeof getResults>>) => (r.state === "ready" ? r.groups.filter((g) => g.shown).map((g) => g.name) : []);

  it("withholds a group that would show for the first time while an earlier reading makes it unsafe, and shows it otherwise", async () => {
    const { id, items } = await newAssessment();
    await changeAssessmentStatus(db, orgA, id, "open");
    await addMany(id, items, 10, "Ops", 4);
    await addMany(id, items, 5, "Sales", 3);
    await addMany(id, items, 2, "Lab", 1);
    expect(shownNames(await getResults(db, orgA, id))).toEqual(["Ops"]);
    await addMany(id, items, 5, "Lab", 5);
    const second = await getResults(db, orgA, id);
    // The figures still move on; only the new groups wait.
    expect(second).toMatchObject({ responses: 22 });
    expect(shownNames(second)).toEqual(["Ops"]);

    // The same start, but the new answers come from both groups: nothing small can be worked out.
    const mixed = await newAssessment();
    await changeAssessmentStatus(db, orgA, mixed.id, "open");
    await addMany(mixed.id, mixed.items, 10, "Ops", 4);
    await addMany(mixed.id, mixed.items, 5, "Sales", 3);
    await addMany(mixed.id, mixed.items, 2, "Lab", 1);
    await getResults(db, orgA, mixed.id);
    await addMany(mixed.id, mixed.items, 5, "Lab", 5);
    await addMany(mixed.id, mixed.items, 3, "Sales", 3);
    expect(shownNames(await getResults(db, orgA, mixed.id))).toEqual(["Lab", "Ops", "Sales"]);
  });

  it("does the same for a statement that would show in a group for the first time", async () => {
    const { id, items } = await newAssessment();
    await changeAssessmentStatus(db, orgA, id, "open");
    await addMany(id, items, 10, "Ops", 4);
    await addMany(id, items, 5, "Sales", 3);
    await addMany(id, items, 2, "Lab", 1);
    await addMany(id, items, 5, "Lab", 5, true);
    const first = items.find((i) => i.type === "rating")!.id;
    const ratedBy = (r: Awaited<ReturnType<typeof getResults>>, name: string) => {
      const g = r.state === "ready" && r.groups.find((x) => x.name === name);
      return g && g.shown ? g.scores.competencies.flatMap((c) => c.items).find((i) => i.itemId === first)!.rated : null;
    };
    const before = await getResults(db, orgA, id);
    expect([ratedBy(before, "Ops"), ratedBy(before, "Sales"), ratedBy(before, "Lab")]).toEqual([10, 0, 0]);
    await addMany(id, items, 5, "Lab", 5);
    const after = await getResults(db, orgA, id);
    expect(after).toMatchObject({ responses: 27 });
    expect([ratedBy(after, "Ops"), ratedBy(after, "Sales"), ratedBy(after, "Lab")]).toEqual([10, 0, 0]);
  });

  it("checks new groups against figures stored before the history was kept, and keeps every group already shown", async () => {
    const { id, items } = await newAssessment();
    await changeAssessmentStatus(db, orgA, id, "open");
    await addMany(id, items, 10, "Ops", 4);
    await addMany(id, items, 5, "Sales", 3);
    await addMany(id, items, 2, "Lab", 1);
    await getResults(db, orgA, id);
    const [row] = await db.select().from(assessment).where(eq(assessment.id, id));
    const old = { ...row.frozenResults! };
    delete old.history;
    await db.update(assessment).set({ frozenResults: old }).where(eq(assessment.id, id));
    await addMany(id, items, 5, "Lab", 5);
    const after = await getResults(db, orgA, id);
    expect(after).toMatchObject({ responses: 22 });
    expect(shownNames(after)).toEqual(["Ops"]);
    expect(JSON.stringify(after)).not.toContain("history");
  });

  it("keeps the stored figures when nothing says which responses they counted and more have come in", async () => {
    for (const version of [1, 2]) {
      const { id, items } = await newAssessment();
      await changeAssessmentStatus(db, orgA, id, "open");
      await addMany(id, items, 10, "Ops", 4);
      await addMany(id, items, 5, "Sales", 3);
      await addMany(id, items, 2, "Lab", 1);
      const first = await getResults(db, orgA, id);
      await db.update(assessment).set({ frozenResults: { version, results: first } }).where(eq(assessment.id, id));
      await addMany(id, items, 5, "Lab", 5);
      const after = await getResults(db, orgA, id);
      expect(after).toMatchObject({ responses: 17, behind: 5 });
      expect(shownNames(after)).toEqual(["Ops"]);
    }
  });

  it("answers for a survey left open and frozen at once by a reopen that didn't finish", async () => {
    const { id, items } = await newAssessment();
    await changeAssessmentStatus(db, orgA, id, "open");
    await addMany(id, items, 5, "Ops", 4);
    await changeAssessmentStatus(db, orgA, id, "close");
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    await addMany(id, items, 5, "Ops", 2);
    // Its close date passes between the reader's clock and the database's: it still answers.
    await db.update(assessment).set({ closeAt: new Date(Date.now() - 50) }).where(eq(assessment.id, id));
    expect(await getResults(db, orgA, id, new Date(Date.now() - 1000))).toMatchObject({ state: "ready" });
    await db.update(assessment).set({ closeAt: null }).where(eq(assessment.id, id));
    expect(await getResults(db, orgA, id)).toMatchObject({ responses: 10 });
  });

  it("doesn't freeze a survey whose close date moved after it was read", async () => {
    const { id, items } = await newAssessment();
    await changeAssessmentStatus(db, orgA, id, "open");
    await addMany(id, items, 5, "Ops", 4);
    const passed = new Date(Date.now() - 1000);
    const { storeSnapshot } = await import("./response-data");
    await db.update(assessment).set({ closeAt: new Date(Date.now() + 86_400_000) }).where(eq(assessment.id, id));
    expect(await storeSnapshot(db, id, { frozenAt: null, frozen: null }, { version: 2, results: {} }, passed)).toBe(false);
    await db.update(assessment).set({ closeAt: passed }).where(eq(assessment.id, id));
    expect(await storeSnapshot(db, id, { frozenAt: null, frozen: null }, { version: 2, results: {} }, passed)).toBe(true);
  });

  it("never stores figures over ones a reader stored after it read", async () => {
    const { id, items } = await newAssessment();
    await changeAssessmentStatus(db, orgA, id, "open");
    for (let n = 0; n < 5; n++) await addResponse(id, items, 4, null);
    const [before] = await db.select().from(assessment).where(eq(assessment.id, id));
    await getResults(db, orgA, id);
    const { storeSnapshot } = await import("./response-data");
    // A close that read the row before the open reader stored its figures can't freeze over them.
    const stale = { frozenAt: before.resultsFrozenAt, frozen: before.frozenResults };
    expect(await storeSnapshot(db, id, stale, { version: 2, results: {} }, new Date())).toBe(false);
    expect(await storeSnapshot(db, id, stale, { version: 2, results: {} }, null)).toBe(false);
  });

  it("never returns the server-only counts or response ids", async () => {
    const { id, items } = await newAssessment();
    for (let n = 0; n < 5; n++) await addResponse(id, items, 4, "Ops");
    const results = await getResults(db, orgA, id);
    const [row] = await db.select().from(assessment).where(eq(assessment.id, id));
    expect(row.frozenResults?.included).toHaveLength(5);
    const json = JSON.stringify(results);
    expect(json).not.toContain("included");
    expect(json).not.toContain("seen");
    for (const responseId of row.frozenResults!.included!) expect(json).not.toContain(responseId);
  });

  it("never returns another organization's results", async () => {
    const { id, items } = await newAssessment();
    for (let n = 0; n < 5; n++) await addResponse(id, items, 3, null);
    expect(await getResults(db, orgB, id)).toEqual({ state: "not-found" });
    expect((await getResults(db, orgA, id)).state).toBe("ready");
  });
  it("freezes results when an assessment closes, and keeps them through a reopen until they can safely change", async () => {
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

    // Reopening unfreezes, but one extra answer isn't enough to show new figures.
    expect(await changeAssessmentStatus(db, orgA, id, "reopen")).toBe("ok");
    const reopened = await getResults(db, orgA, id);
    if (reopened.state !== "ready") throw new Error("expected ready");
    expect(reopened.frozenAt).toBeUndefined();
    expect(reopened.responses).toBe(5);
    const [row] = await db.select().from(assessment).where(eq(assessment.id, id));
    expect(row.frozenResults).not.toBeNull();
    expect(row.resultsFrozenAt).toBeNull();
    for (let n = 0; n < 4; n++) await addResponse(id, items, 1, null);
    expect(await getResults(db, orgA, id)).toMatchObject({ responses: 10 });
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

  it("keeps an old snapshot's comment themes when retention deleted the comments", async () => {
    const { id, items } = await newAssessment();
    await changeAssessmentStatus(db, orgA, id, "open");
    for (let n = 0; n < 5; n++) await addResponse(id, items, 3, null);
    await changeAssessmentStatus(db, orgA, id, "close");
    const first = await getResults(db, orgA, id);
    if (first.state !== "ready") throw new Error("expected ready");
    const themes = [{ name: "Kept theme", count: 5, keywords: ["kept"], examples: [] }];
    // As retention leaves it: comments gone from answers and the snapshot, themes kept, with an older version.
    await db.update(answer).set({ comment: null }).where(inArray(answer.itemId, items.map((i) => i.id)));
    await db
      .update(assessment)
      .set({ commentsDeletedAt: new Date(), frozenResults: { version: 1, results: { ...first, comments: [], themes } } })
      .where(eq(assessment.id, id));
    const again = await getResults(db, orgA, id);
    if (again.state !== "ready") throw new Error("expected ready");
    expect(again.themes).toEqual(themes);
    expect(again.comments).toEqual([]);
    expect(again.scores).toEqual(first.scores);
  });

  it("keeps the closed figures after reopening until 5 or more new answers are in", async () => {
    const { id, items } = await newAssessment();
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    for (let n = 0; n < 5; n++) await addResponse(id, items, 4, "Ops");
    await changeAssessmentStatus(db, orgA, id, "close");
    await changeAssessmentStatus(db, orgA, id, "reopen");
    await addResponse(id, items, 1, "Ops");

    for (const change of [null, "close"] as const) {
      if (change) await changeAssessmentStatus(db, orgA, id, change);
      expect(await getResults(db, orgA, id)).toMatchObject({ responses: 5, scores: { overall: { mean: 4 } } });
    }
    await changeAssessmentStatus(db, orgA, id, "reopen");
    for (let n = 0; n < 4; n++) await addResponse(id, items, 1, "Ops");
    expect(await getResults(db, orgA, id)).toMatchObject({ responses: 10 });
  });

  /** Responses whose Workload runs the other way to everything else. */
  async function addMoods(assessmentId: string, items: (typeof item.$inferSelect)[], from: number, to: number) {
    const people = await db
      .insert(response)
      .values(Array.from({ length: to - from }, (_, n) => ({ assessmentId, groupTag: n % 2 ? "Ops" : "Sales", submittedOn: "2026-12-12" })))
      .returning();
    const ratings = items.filter((i) => i.type === "rating");
    const first = ratings[0].competencyId;
    await db.insert(answer).values(
      people.flatMap((r, n) => ratings.map((i) => ({ responseId: r.id, itemId: i.id, rating: i.competencyId === first ? 5 - ((from + n) % 5) : 1 + ((from + n) % 5), dontKnow: false }))),
    );
  }

  it("shows which themes move together from 30 responses, in words, for everyone only", async () => {
    const { id, items } = await newAssessment();
    await addMoods(id, items, 0, 29);
    const before = await getResults(db, orgA, id);
    if (before?.state !== "ready") throw new Error("not ready");
    expect(before.links).toEqual([]);

    await addMoods(id, items, 29, 39);
    const after = await getResults(db, orgA, id);
    if (after?.state !== "ready") throw new Error("not ready");
    expect(after.links!.length).toBeGreaterThan(0);
    const first = items.find((i) => i.type === "rating")!.competencyId;
    for (const link of after.links!) {
      // Only the pair and a word: no figure to work backwards from.
      expect(Object.keys(link).sort()).toEqual(["a", "b", "level"]);
      expect(link.level).toBe([link.a, link.b].includes(first!) ? "opposite" : "close");
    }
    expect(JSON.stringify(after.groups)).not.toContain("level");
  });
});
