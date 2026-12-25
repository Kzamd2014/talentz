/**
 * Creating and editing assessments against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI).
 */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { assessment, organization, template } from "@/db/schema";
import { syncBundledTemplates } from "@/templates/sync";
import { createAssessment, getAssessmentForBuilder, listTemplates, saveDraft } from "./builder";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("assessment builder (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  let pulseId = "";
  let privateTemplateB = "";

  beforeAll(async () => {
    await syncBundledTemplates(db);
    [{ id: orgA }] = await db.insert(organization).values({ name: "Builder test A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Builder test B" }).returning();
    [{ id: pulseId }] = await db
      .select({ id: template.id })
      .from(template)
      .where(eq(template.key, "engagement-pulse"));
    [{ id: privateTemplateB }] = await db
      .insert(template)
      .values({
        orgId: orgB,
        name: "B's own template",
        kind: "pulse",
        content: { competencies: [{ name: "X", items: [{ text: "Y" }] }], commentQuestions: [] },
      })
      .returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  it("offers the bundled templates, and never another organization's own", async () => {
    const names = (await listTemplates(db, orgA)).map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["Engagement pulse", "Leadership competencies", "Change readiness"]));
    expect(names).not.toContain("B's own template");
    expect(await createAssessment(db, orgA, privateTemplateB, "Sneaky")).toBeNull();
  });

  it("copies a template into a new draft", async () => {
    const id = (await createAssessment(db, orgA, pulseId, "From pulse"))!;
    const a = (await getAssessmentForBuilder(db, orgA, id))!;
    expect(a.status).toBe("draft");
    expect(a.templateName).toBe("Engagement pulse");
    expect(a.draft.competencies.map((c) => c.name)).toEqual([
      "Clarity",
      "Support",
      "Growth",
      "Workload and belonging",
    ]);
    expect(a.draft.competencies.flatMap((c) => c.items)).toHaveLength(12);
    expect(a.draft.commentQuestions).toHaveLength(2);
    expect(a.draft.competencies[0].targetLevel).toBe(4);
  });

  it("starts a blank draft with nothing in it", async () => {
    const id = (await createAssessment(db, orgA, null, "Blank"))!;
    const a = (await getAssessmentForBuilder(db, orgA, id))!;
    expect(a.draft).toEqual({ name: "Blank", competencies: [], extraQuestions: [], commentQuestions: [] });
  });

  it("saves every kind of edit, and editing never changes the template", async () => {
    const [before] = await db.select().from(template).where(eq(template.id, pulseId));
    const id = (await createAssessment(db, orgA, pulseId, "To edit"))!;
    const { draft } = (await getAssessmentForBuilder(db, orgA, id))!;

    const [first, second] = draft.competencies;
    const edited = {
      name: "Edited",
      competencies: [
        {
          ...second,
          name: "Support (edited)",
          targetLevel: 3,
          items: [{ ...second.items[0], text: "Changed text", allowDontKnow: false }, ...second.items.slice(1)],
        },
        { ...first, items: first.items.slice(0, 1) },
        { id: randomUUID(), name: "New theme", description: "Added", targetLevel: null, items: [{ id: randomUUID(), text: "New statement", allowDontKnow: true }] },
      ],
      extraQuestions: [
        { id: randomUUID(), type: "recommend" as const, text: "How likely?", options: [] },
        { id: randomUUID(), type: "choice" as const, text: "Which one?", options: ["This", "That"] },
      ],
      commentQuestions: [{ id: randomUUID(), text: "A new question?" }],
    };
    expect(await saveDraft(db, orgA, id, edited)).toBe("saved");

    const after = (await getAssessmentForBuilder(db, orgA, id))!;
    expect(after.draft.name).toBe("Edited");
    expect(after.draft.extraQuestions).toMatchObject([
      { type: "recommend", text: "How likely?", options: [] },
      { type: "choice", text: "Which one?", options: ["This", "That"] },
    ]);
    expect(after.draft.competencies.map((c) => c.name)).toEqual(["Support (edited)", "Clarity", "New theme"]);
    expect(after.draft.competencies[0].targetLevel).toBe(3);
    expect(after.draft.competencies[0].items[0]).toMatchObject({ text: "Changed text", allowDontKnow: false });
    expect(after.draft.competencies[1].items).toHaveLength(1);
    expect(after.draft.competencies[2].targetLevel).toBeNull();
    expect(after.draft.commentQuestions.map((q) => q.text)).toEqual(["A new question?"]);
    // Existing ids are kept.
    expect(after.draft.competencies[0].id).toBe(second.id);

    const [templateAfter] = await db.select().from(template).where(eq(template.id, pulseId));
    expect(templateAfter.content).toEqual(before.content);
    expect(templateAfter.name).toBe(before.name);
  });

  it("won't take over ids that belong to another assessment", async () => {
    const one = (await createAssessment(db, orgA, pulseId, "One"))!;
    const two = (await createAssessment(db, orgA, pulseId, "Two"))!;
    const oneDraft = (await getAssessmentForBuilder(db, orgA, one))!.draft;
    expect(await saveDraft(db, orgA, two, oneDraft)).toBe("saved");
    const twoIds = (await getAssessmentForBuilder(db, orgA, two))!.draft.competencies.map((c) => c.id);
    expect(twoIds).not.toContain(oneDraft.competencies[0].id);
    expect((await getAssessmentForBuilder(db, orgA, one))!.draft).toEqual(oneDraft);
  });

  it("can't read or edit another organization's assessment", async () => {
    const id = (await createAssessment(db, orgB, pulseId, "B's"))!;
    expect(await getAssessmentForBuilder(db, orgA, id)).toBeNull();
    const draft = (await getAssessmentForBuilder(db, orgB, id))!.draft;
    expect(await saveDraft(db, orgA, id, { ...draft, name: "Hacked" })).toBe("not-found");
    expect((await getAssessmentForBuilder(db, orgB, id))!.draft.name).toBe("B's");
  });

  it("only drafts can be edited", async () => {
    const id = (await createAssessment(db, orgA, pulseId, "Open one"))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    const draft = (await getAssessmentForBuilder(db, orgA, id))!.draft;
    expect(await saveDraft(db, orgA, id, { ...draft, name: "Changed" })).toBe("not-draft");
  });
});
