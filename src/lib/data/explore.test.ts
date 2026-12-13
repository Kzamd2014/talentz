/**
 * The interactive results view against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI). It must only offer what getResults shows.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, item, organization, response } from "@/db/schema";
import { createAssessment, listTemplates } from "./builder";
import { getExploreData } from "./explore";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("interactive results view (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Explore A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Explore B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function newAssessment(orgId = orgA, parent?: { id: string; round: number }) {
    const pulse = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgId, pulse.id, "Explore test"))!;
    await db
      .update(assessment)
      .set({ status: "open", ...(parent ? { parentAssessmentId: parent.id, round: parent.round + 1 } : {}) })
      .where(eq(assessment.id, id));
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    return { id, items };
  }

  async function addResponses(
    { id, items }: { id: string; items: (typeof item.$inferSelect)[] },
    n: number,
    rating: number,
    groupTag: string | null,
  ) {
    for (let k = 0; k < n; k++) {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values(
        items.map((i) =>
          i.type === "rating"
            ? { responseId: r.id, itemId: i.id, rating, dontKnow: false, comment: null }
            : { responseId: r.id, itemId: i.id, rating: null, dontKnow: false, comment: `Secret note ${groupTag}` },
        ),
      );
    }
  }

  it("is locked under 5 responses", async () => {
    const a = await newAssessment();
    await addResponses(a, 4, 4, "Ops");
    expect(await getExploreData(db, orgA, a.id)).toEqual({ state: "locked" });
    expect(await getExploreData(db, orgB, a.id)).toEqual({ state: "not-found" });
  });

  it("offers only shown groups, with section averages and no statement figures", async () => {
    const a = await newAssessment();
    await addResponses(a, 6, 4, "Ops");
    await addResponses(a, 5, 2, "Sales");
    await addResponses(a, 2, 1, "Fin");
    const data = await getExploreData(db, orgA, a.id);
    if (data.state !== "ready") throw new Error(`expected ready, got ${data.state}`);

    // Fin has 2: hidden. Left over = 2, so the smallest shown group (Sales) is withheld too.
    expect(data.views.map((v) => v.label)).toEqual(["Everyone", "Ops"]);
    expect(data.hiddenGroups).toEqual(["Fin", "Sales"]);
    const [everyone, ops] = data.views;
    expect(everyone.sections.every((s) => s.statements.length > 0)).toBe(true);
    expect(ops.sections.every((s) => s.statements.length === 0)).toBe(true);
    expect(ops.overall).toBe(4);

    // No comment text reaches the view at all, and hidden groups bring no figures.
    const json = JSON.stringify(data);
    expect(json).not.toContain("Secret");
    expect(json).not.toContain("group:Fin");
    expect(json).not.toContain("group:Sales");
  });

  it("offers earlier rounds only when they're unlocked, and only in the same organization", async () => {
    const r1 = await newAssessment();
    await addResponses(r1, 5, 2, "Ops");
    const r2 = await newAssessment(orgA, { id: r1.id, round: 1 });
    await addResponses(r2, 3, 3, "Ops");
    const r3 = await newAssessment(orgA, { id: r2.id, round: 2 });
    await addResponses(r3, 5, 4, "Ops");

    const data = await getExploreData(db, orgA, r3.id);
    if (data.state !== "ready") throw new Error(`expected ready, got ${data.state}`);
    expect(data.round).toBe(3);
    expect(data.rounds.map((r) => r.round)).toEqual([1]);
    expect(data.lockedRounds).toEqual([2]);
    expect(data.rounds[0].views.everyone.overall).toBe(2);
    expect(data.rounds[0].views["group:Ops"].overall).toBe(2);

    // A parent in another organization is never followed.
    const other = await newAssessment(orgB);
    await addResponses(other, 5, 1, null);
    const child = await newAssessment(orgA, { id: other.id, round: 1 });
    await addResponses(child, 5, 5, null);
    const crossOrg = await getExploreData(db, orgA, child.id);
    if (crossOrg.state !== "ready") throw new Error("expected ready");
    expect(crossOrg.rounds).toEqual([]);
    expect(crossOrg.lockedRounds).toEqual([]);
  });
});
