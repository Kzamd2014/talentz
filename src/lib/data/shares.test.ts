/**
 * Report share links against a real Postgres (skipped without DATABASE_URL;
 * always runs in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { actionPlan, answer, assessment, item, organization, reportShare, response } from "@/db/schema";
import { hashToken } from "@/lib/invites/token";
import { createAssessment, listTemplates } from "./builder";
import { createShare, getSharedReport, listShares, turnOffShare } from "./shares";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("report share links (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Share A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Share B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function openAssessment(orgId = orgA) {
    const pulse = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgId, pulse.id, "Share test"))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    return { id, items };
  }

  async function addResponses(
    a: { id: string; items: (typeof item.$inferSelect)[] },
    n: number,
    groupTag: string | null,
    rating = 4,
  ) {
    for (let k = 0; k < n; k++) {
      const [r] = await db.insert(response).values({ assessmentId: a.id, groupTag, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values(
        a.items.map((i) =>
          i.type === "rating"
            ? { responseId: r.id, itemId: i.id, rating, dontKnow: false, comment: null }
            : { responseId: r.id, itemId: i.id, rating: null, dontKnow: false, comment: `Workload is a secret worry ${k}` },
        ),
      );
    }
  }

  it("stores only a hash of the token, and checks the input and the organization", async () => {
    const a = await openAssessment();
    const made = await createShare(db, orgA, null, a.id, { label: "  Leadership   team ", days: 30 });
    if (!made.ok) throw new Error(made.reason);
    const [row] = await db.select().from(reportShare).where(eq(reportShare.id, made.id));
    expect(row.tokenHash).toBe(hashToken(made.token));
    expect(JSON.stringify(row)).not.toContain(made.token);
    expect(row.label).toBe("Leadership team");
    expect(Math.round((row.expiresAt.getTime() - row.createdAt.getTime()) / 86_400_000)).toBe(30);

    expect(await createShare(db, orgB, null, a.id, { label: "x", days: 30 })).toEqual({ ok: false, reason: "not-found" });
    expect(await createShare(db, orgA, null, a.id, { label: " ", days: 30 })).toEqual({ ok: false, reason: "label" });
    expect(await createShare(db, orgA, null, a.id, { label: "x", days: 365 })).toEqual({ ok: false, reason: "days" });
    await db.update(assessment).set({ status: "draft" }).where(eq(assessment.id, a.id));
    expect(await createShare(db, orgA, null, a.id, { label: "x", days: 30 })).toEqual({ ok: false, reason: "draft" });

    // Listing never returns the hash, and another organization sees nothing.
    const listed = await listShares(db, orgA, a.id);
    expect(listed).toHaveLength(1);
    expect(JSON.stringify(listed)).not.toContain(row.tokenHash);
    expect(await listShares(db, orgB, a.id)).toEqual([]);
  });

  it("shows only the count under 5 responses, then the report without any comments", async () => {
    const a = await openAssessment();
    const made = await createShare(db, orgA, null, a.id, { label: "Board", days: 7 });
    if (!made.ok) throw new Error(made.reason);
    await addResponses(a, 4, "Ops");

    const locked = await getSharedReport(db, made.token);
    expect(locked).toMatchObject({ state: "locked", orgName: "Share A", needed: 5, closed: false });
    // Not even the count: readings over time would show when each person answered.
    for (const leak of ["Workload", "Ops", "4.00", "mean", "responses"]) expect(JSON.stringify({ ...locked, expiresAt: null })).not.toContain(leak);

    await addResponses(a, 2, "Ops");
    await addResponses(a, 2, "Sales");
    await db.insert(actionPlan).values({
      assessmentId: a.id,
      content: { items: [{ title: "Clear priorities", owner: "Head of ops" }] },
      generatedBy: "template",
    });
    const ready = await getSharedReport(db, made.token);
    if (ready.state !== "ready") throw new Error(`expected ready, got ${ready.state}`);
    expect(ready.responses).toBe(8);
    expect(ready.overall).toBe(4);
    expect(ready.themes.length).toBeGreaterThan(0);
    expect(ready.themes.every((t) => Object.keys(t).sort().join() === "count,name")).toBe(true);
    expect(ready.themes.every((t) => t.count === null || t.count >= 5)).toBe(true);
    expect(ready.plan).toEqual([{ title: "Clear priorities", owner: "Head of ops" }]);
    // Ops 6, Sales 2: Sales is hidden, and Ops too (the 2 left over could be worked out).
    expect(ready.groups).toEqual([]);
    expect(ready.hiddenGroups).toEqual(["Ops", "Sales"]);
    // Not a word of any comment, and no statement text.
    const json = JSON.stringify(ready);
    expect(json).not.toContain("secret worry");
    for (const i of a.items) expect(json).not.toContain(i.text);

    const [row] = await db.select().from(reportShare).where(eq(reportShare.id, made.id));
    expect(row.lastOpenedAt).not.toBeNull();
  });

  it("moves its figures on only after 5 or more new responses, for every link to the report", async () => {
    const a = await openAssessment();
    const first = await createShare(db, orgA, null, a.id, { label: "Board", days: 7 });
    const second = await createShare(db, orgA, null, a.id, { label: "Execs", days: 7 });
    if (!first.ok || !second.ok) throw new Error("expected links");
    await addResponses(a, 5, "Ops", 2);
    await addResponses(a, 5, "Sales", 4);
    const at10 = await getSharedReport(db, first.token);
    if (at10.state !== "ready") throw new Error(`expected ready, got ${at10.state}`);
    expect(at10).toMatchObject({ responses: 10, overall: 3, behind: false });
    // Ops 5 and Sales 5 are both shown, with section averages only.
    expect(at10.groups.map((g) => [g.name, g.responses])).toEqual([["Ops", 5], ["Sales", 5]]);
    expect(Object.values(at10.groups[0].sections).every((m) => m === 2)).toBe(true);

    // One more person answers: neither link changes, so the two readings can't be compared.
    await addResponses(a, 1, "Ops", 5);
    for (const token of [first.token, second.token]) {
      const after = await getSharedReport(db, token);
      if (after.state !== "ready") throw new Error("expected ready");
      expect(after).toMatchObject({ responses: 10, overall: 3, behind: true });
      expect(after.groups).toEqual(at10.groups);
    }
    // Four more (5 since the last figures): both move on together.
    await addResponses(a, 4, "Ops", 5);
    const at15 = await getSharedReport(db, second.token);
    if (at15.state !== "ready") throw new Error("expected ready");
    expect(at15).toMatchObject({ responses: 15, behind: false });
    expect((await getSharedReport(db, first.token)) as object).toMatchObject({ responses: 15 });
  });

  it("keeps all the earlier figures when the total moves by 5 but one group moved by only 1 to 4", async () => {
    const a = await openAssessment();
    const link = await createShare(db, orgA, null, a.id, { label: "Board", days: 7 });
    if (!link.ok) throw new Error("expected a link");
    await addResponses(a, 5, "Ops", 2);
    await addResponses(a, 5, "Sales", 4);
    const before = await getSharedReport(db, link.token);
    if (before.state !== "ready") throw new Error("expected ready");
    // One more in Ops and four in Sales: the total moves by 5, but Ops by only 1.
    await addResponses(a, 1, "Ops", 5);
    await addResponses(a, 4, "Sales", 1);
    const after = await getSharedReport(db, link.token);
    if (after.state !== "ready") throw new Error("expected ready");
    // A fresh total beside an old group would give away the new answers by subtraction.
    expect(after).toMatchObject({ responses: 10, overall: before.overall, behind: true });
    expect(after.groups).toEqual(before.groups);
    // Once every group has moved by 0 or 5 or more, everything moves on together.
    await addResponses(a, 4, "Ops", 5);
    await addResponses(a, 1, "Sales", 1);
    expect((await getSharedReport(db, link.token)) as object).toMatchObject({ responses: 20, behind: false });
  });

  it("is unavailable when unknown, expired, turned off or malformed", async () => {
    const a = await openAssessment();
    const made = await createShare(db, orgA, null, a.id, { label: "Execs", days: 7 });
    if (!made.ok) throw new Error(made.reason);
    expect((await getSharedReport(db, made.token)).state).toBe("locked");

    const later = new Date(Date.now() + 8 * 86_400_000);
    expect(await getSharedReport(db, made.token, later)).toEqual({ state: "unavailable" });
    expect(await getSharedReport(db, "x".repeat(43))).toEqual({ state: "unavailable" });
    expect(await getSharedReport(db, "not a token")).toEqual({ state: "unavailable" });

    expect(await turnOffShare(db, orgB, a.id, made.id)).toBe(false);
    expect(await turnOffShare(db, orgA, a.id, made.id)).toBe(true);
    expect(await turnOffShare(db, orgA, a.id, made.id)).toBe(false);
    expect(await getSharedReport(db, made.token)).toEqual({ state: "unavailable" });
  });

  it("is deleted with its assessment", async () => {
    const a = await openAssessment();
    const made = await createShare(db, orgA, null, a.id, { label: "Execs", days: 7 });
    if (!made.ok) throw new Error(made.reason);
    await db.delete(assessment).where(eq(assessment.id, a.id));
    expect(await db.select().from(reportShare).where(eq(reportShare.id, made.id))).toEqual([]);
    expect(await getSharedReport(db, made.token)).toEqual({ state: "unavailable" });
  });
});
