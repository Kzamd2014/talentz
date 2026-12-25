/**
 * Slides against a real Postgres (skipped without DATABASE_URL; always runs in
 * CI): the anonymity floor, and what must never be anywhere in the file.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { actionPlan, answer, assessment, item, organization, response } from "@/db/schema";
import { allText } from "@/test/unzip";
import { createAssessment, listTemplates } from "./builder";
import { writeProgress } from "./plan-progress";
import { createRerun } from "./reruns";
import { getResultsDeck } from "./slides";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("slides (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Slides A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Slides B" }).returning();
  });
  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function respond(id: string, groups: (string | null)[]) {
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    for (const [n, groupTag] of groups.entries()) {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag, submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values(
        items.map((i) => ({
          responseId: r.id,
          itemId: i.id,
          rating: i.type === "rating" ? 4 : null,
          dontKnow: false,
          comment: i.type === "rating" || n > 2 ? null : "Workload is a private worry",
        })),
      );
    }
    return items;
  }

  async function survey(groups: (string | null)[]) {
    const pulse = (await listTemplates(db, orgA)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgA, pulse.id, "Slides test"))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    const items = await respond(id, groups);
    return { id, statement: items.find((i) => i.type === "rating")!.text };
  }

  it("makes nothing from 4 responses, a file from 5, and nothing for another organization", async () => {
    expect(await getResultsDeck(db, orgA, "Slides A", (await survey(Array(4).fill(null))).id)).toBeNull();
    const { id } = await survey(Array(5).fill(null));
    expect(await getResultsDeck(db, orgA, "Slides A", id)).toMatchObject({ name: "Slides test" });
    expect(await getResultsDeck(db, orgB, "Slides B", id)).toBeNull();
  });

  it("holds no comment, statement, small theme count or small group's figures anywhere", async () => {
    // Sales alone would pass, but the total minus Sales would give Legal's 3.
    const { id, statement } = await survey([...Array(6).fill("Sales"), ...Array(3).fill("Legal")]);
    const [plan] = await db.insert(actionPlan).values({ assessmentId: id, generatedBy: "template", content: { items: [{ id: "one", title: "Follow up", detail: "3 comments mention this. Share it.", due: "2027-03-15" }] } }).returning({ id: actionPlan.id });
    await writeProgress(db, "action-plan", plan.id, new Map([["one", "in_progress"]]));
    const text = allText((await getResultsDeck(db, orgA, "Slides A", id))!.file);
    expect(text).toContain("Fewer than 5 comments");
    expect(text).toContain("Fewer than 5 comments mention this. Share it.");
    expect(text).toContain("Mar 15, 2027");
    expect(text).toContain("In progress");
    expect(text).not.toContain("private worry");
    expect(text).not.toContain(statement);
    expect(text).not.toMatch(/\b[1-4] comments?\b/);
    expect(text).not.toContain("Scores by group");
    expect(text).not.toContain("Legal");
    expect(text).not.toContain("Sales");
  });

  it("doesn't change while fewer than 5 new answers are in", async () => {
    const { id } = await survey(Array(5).fill(null));
    const first = (await getResultsDeck(db, orgA, "Slides A", id))!.file;
    await respond(id, Array(4).fill(null));
    expect((await getResultsDeck(db, orgA, "Slides A", id))!.file.equals(first)).toBe(true);
    await respond(id, [null]);
    expect(allText((await getResultsDeck(db, orgA, "Slides A", id))!.file)).toContain("from 10 responses");
  });

  it("compares with the earlier round only when that round had 5 responses", async () => {
    for (const [earlier, shown] of [[4, false], [5, true]] as const) {
      const before = await survey(Array(earlier).fill(null));
      const next = await createRerun(db, orgA, before.id);
      if (!next.ok) throw new Error(next.reason);
      await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, next.id));
      await respond(next.id, Array(5).fill(null));
      const text = allText((await getResultsDeck(db, orgA, "Slides A", next.id))!.file);
      expect(text.includes("in round 1")).toBe(shown);
      expect(text.includes(`Round 1 had ${earlier} responses`)).toBe(shown);
    }
  });

  it("names a hidden group beside shown ones, without figures", async () => {
    const { id } = await survey([...Array(6).fill("Sales"), ...Array(3).fill("Legal"), ...Array(2).fill("Audit")]);
    const text = allText((await getResultsDeck(db, orgA, "Slides A", id))!.file);
    expect(text).toContain("Sales (6)");
    expect(text).toContain("Not shown, to protect anonymity: Audit, Legal.");
    expect(text).not.toMatch(/(Legal|Audit) \(/);
  });
});
