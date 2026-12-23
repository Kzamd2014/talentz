/**
 * When a survey counts as asking the published questions word for word,
 * against a real Postgres (skipped without DATABASE_URL; always runs in CI).
 */
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { item, organization, template } from "@/db/schema";
import { PUBLISHED_READINESS_KEY } from "@/templates/readiness-published";
import { createAssessment } from "./builder";
import { usesPublishedQuestions } from "./question-source";
import { hasReadinessView, READINESS_TEMPLATE_KEY } from "./readiness";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("published questions (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Published A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Published B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function start(key: string) {
    const [t] = await db.select().from(template).where(eq(template.key, key));
    return (await createAssessment(db, orgA, t.id, "Readiness"))!;
  }

  it("is true for an unchanged copy, which also gets the readiness view, and never for another organization", async () => {
    const id = await start(PUBLISHED_READINESS_KEY);
    expect(await usesPublishedQuestions(db, orgA, id)).toBe(true);
    expect(await usesPublishedQuestions(db, orgB, id)).toBe(false);
    expect(await hasReadinessView(db, orgA, id)).toBe(true);
  });

  it("is false once a statement is reworded or removed", async () => {
    for (const change of ["reword", "remove"]) {
      const id = await start(PUBLISHED_READINESS_KEY);
      const [first] = await db.select().from(item).where(and(eq(item.assessmentId, id), eq(item.type, "rating"))).limit(1);
      if (change === "reword") await db.update(item).set({ text: `${first.text} Really.` }).where(eq(item.id, first.id));
      else await db.delete(item).where(eq(item.id, first.id));
      expect(await usesPublishedQuestions(db, orgA, id)).toBe(false);
    }
  });

  it("is false for Talentz's own statements", async () => {
    expect(await usesPublishedQuestions(db, orgA, await start(READINESS_TEMPLATE_KEY))).toBe(false);
  });
});
