/**
 * The template library against a real Postgres (skipped without DATABASE_URL;
 * always runs in CI).
 */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, change, item, organization, person, response, stakeholder, template } from "@/db/schema";
import { parsePack, serializePack } from "@/lib/packs/format";
import { syncBundledTemplates } from "@/templates/sync";
import { createAssessment, getAssessmentForBuilder, saveDraft } from "./builder";
import { list360Templates, start360 } from "./feedback";
import { addPerson } from "./people";
import { addTemplates, alreadyHere, assessmentAsTemplate, deleteTemplate, getShareable, listLibrary, MAX_OWN_TEMPLATES } from "./template-library";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("template library (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = randomUUID().slice(0, 8);
  let orgA = "";
  let orgB = "";
  let pulseId = "";
  let leadership360Id = "";
  let kimId = "";

  const save = async (assessmentId: string, name = "Copy", description = "") => {
    const made = (await assessmentAsTemplate(db, orgA, assessmentId, { name, description }))!;
    const added = await addTemplates(db, orgA, [made.template]);
    if (!added.ok) throw new Error(added.reason);
    return { made, id: added.ids[0] };
  };

  beforeAll(async () => {
    await syncBundledTemplates(db);
    [{ id: orgA }] = await db.insert(organization).values({ name: "Acme Rail" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Library B" }).returning();
    [{ id: pulseId }] = await db.select({ id: template.id }).from(template).where(eq(template.key, "engagement-pulse"));
    [{ id: leadership360Id }] = await db.select({ id: template.id }).from(template).where(eq(template.key, "leadership-360"));
    await addPerson(db, orgA, { name: "Kim Lee", email: `kim-${run}@library.test`, jobTitle: null, teamId: null });
    [{ id: kimId }] = await db.select({ id: person.id }).from(person).where(eq(person.orgId, orgA));
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  it("saves an edited survey with its suggested actions and credit, and reads it back from a file", async () => {
    const id = (await createAssessment(db, orgA, pulseId, "Spring"))!;
    const { draft } = (await getAssessmentForBuilder(db, orgA, id))!;
    draft.competencies[0].items[0].text = "At Acme Rail I know who Kim Lee is.";
    draft.competencies[1].name = "Renamed";
    await saveDraft(db, orgA, id, draft);

    const { made, id: savedId } = await save(id, "Pulse for Acme Rail");
    expect(made.replaced).toBe(3);
    const [shared] = await getShareable(db, orgA, [savedId]);
    expect(shared).toMatchObject({ own: true, name: "Pulse for our organization", kind: "pulse", replaced: 0 });
    expect(shared.license).toMatch(/^Based on "Engagement pulse"\. CC BY 4\.0/);
    expect(shared.content.competencies[0].items[0].text).toBe("At our organization I know who [name] is.");
    expect(shared.content.competencies[0].suggestions?.length).toBeGreaterThan(0);
    // Actions belong to the section they were written for.
    expect(shared.content.competencies[1].suggestions).toBeUndefined();

    const file = serializePack([shared]);
    expect(file).not.toMatch(/Acme|Kim|Lee|library\.test/);
    for (const secret of [orgA, savedId, id]) expect(file).not.toContain(secret);
    const parsed = parsePack(file);
    if (!parsed.ok) throw new Error(parsed.errors.join());
    const added = await addTemplates(db, orgB, parsed.templates);
    if (!added.ok) throw new Error(added.reason);
    const copy = (await createAssessment(db, orgB, added.ids[0], "In B"))!;
    const inB = (await getAssessmentForBuilder(db, orgB, copy))!.draft;
    expect(inB.competencies.map((c) => c.name)).toEqual(shared.content.competencies.map((c) => c.name));
  });

  it("never carries answers, even from a survey with responses", async () => {
    const id = (await createAssessment(db, orgA, pulseId, "Answered"))!;
    const questions = await db.select().from(item).where(eq(item.assessmentId, id));
    const [r] = await db.insert(response).values({ assessmentId: id, groupTag: "Night shift", submittedOn: "2026-12-01" }).returning({ id: response.id });
    const open = questions.find((q) => q.type === "comment")!;
    await db.insert(answer).values({ responseId: r.id, itemId: open.id, comment: "Secret comment" });
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    const { id: savedId } = await save(id);
    const file = serializePack(await getShareable(db, orgA, [savedId]));
    expect(file).not.toMatch(/Secret comment|Night shift/);
  });

  it("takes out the name of someone who joined after the template was saved", async () => {
    const id = (await createAssessment(db, orgA, pulseId, "Later"))!;
    const { draft } = (await getAssessmentForBuilder(db, orgA, id))!;
    draft.competencies[0].items[0].text = "Robin Marsh explains why.";
    await saveDraft(db, orgA, id, draft);
    const { id: savedId } = await save(id);
    await addPerson(db, orgA, { name: "Robin Marsh", email: `robin-${run}@library.test`, jobTitle: null, teamId: null });
    const [shared] = await getShareable(db, orgA, [savedId]);
    expect(shared.content.competencies[0].items[0].text).toBe("[name] explains why.");
    expect(shared.replaced).toBe(1);
  });

  it("saves a 360 without the person or their code, for 360s only", async () => {
    const started = await start360(db, orgA, { personId: kimId, templateId: leadership360Id });
    if (!started.ok) throw new Error(started.reason);
    const { draft } = (await getAssessmentForBuilder(db, orgA, started.id))!;
    draft.competencies[0].items[0].text = "Kim shares the plan.";
    await saveDraft(db, orgA, started.id, draft);
    const suggested = (await assessmentAsTemplate(db, orgA, started.id))!;
    expect(suggested.template.name).toBe("Leadership 360");
    const { id } = await save(started.id, "Our 360");
    const [shared] = await getShareable(db, orgA, [id]);
    expect(shared.content.audience).toBe("360");
    expect(shared.content.competencies[0].items[0].text).toBe("{name} shares the plan.");
    const [who] = await db.select({ code: person.code }).from(person).where(eq(person.id, kimId));
    expect(JSON.stringify(shared)).not.toContain(who.code);

    expect((await list360Templates(db, orgA)).map((t) => t.name)).toEqual(["Leadership 360", "Our 360"]);
    expect(await createAssessment(db, orgA, id, "As a survey")).toBeNull();
    expect((await start360(db, orgA, { personId: kimId, templateId: id })).ok).toBe(true);
  });

  it("in pseudonymous mode, saving a 360 doesn't give away who it is about", async () => {
    const started = await start360(db, orgA, { personId: kimId, templateId: leadership360Id });
    if (!started.ok) throw new Error(started.reason);
    await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, orgA));
    try {
      const made = (await assessmentAsTemplate(db, orgA, started.id, { name: "Set", description: "Robin Jordan Kim Alex" }))!;
      expect(made.template.description).toBe("Robin Jordan Kim Alex");
      expect(made.replaced).toBe(0);
    } finally {
      await db.update(organization).set({ pseudonymous: false }).where(eq(organization.id, orgA));
    }
  });

  it("takes out people on the stakeholder map and points out groups", async () => {
    const [c] = await db.insert(change).values({ orgId: orgA, name: "Move", startDate: "2026-12-01" }).returning({ id: change.id });
    await db.insert(stakeholder).values(
      ["Anna van der Berg", "Shift supervisors"].map((name, i) => ({ orgId: orgA, changeId: c.id, name, code: `S-${run}-${i}`, influence: 3, support: 3 })),
    );
    const id = (await createAssessment(db, orgA, pulseId, "Map"))!;
    const made = (await assessmentAsTemplate(db, orgA, id, { name: "Map", description: "Anna van der Berg and Shift supervisors" }))!;
    expect(made.template.description).toBe("[name] and Shift supervisors");
    expect(made.check.join()).toContain("Shift supervisors");
  });

  it("keeps organizations apart", async () => {
    const id = (await createAssessment(db, orgA, pulseId, "Private"))!;
    const { id: savedId } = await save(id);
    expect(await assessmentAsTemplate(db, orgB, id)).toBeNull();
    expect(await getShareable(db, orgB, [savedId])).toEqual([]);
    expect((await listLibrary(db, orgB)).map((t) => t.id)).not.toContain(savedId);
    expect(await deleteTemplate(db, orgB, savedId)).toBe(false);
    expect(await deleteTemplate(db, orgA, pulseId)).toBe(false);
    expect(await deleteTemplate(db, orgA, savedId)).toBe(true);
    expect(await getAssessmentForBuilder(db, orgA, id)).not.toBeNull();
  });

  it("notices a template that is already here, and stops at the limit without adding some", async () => {
    const [bundled] = await getShareable(db, orgB, [pulseId]);
    const { id, own, replaced, check, ...pack } = bundled;
    void [id, own, replaced, check];
    expect((await addTemplates(db, orgB, [pack])).ok).toBe(true);
    const library = (await listLibrary(db, orgB)).filter((t) => t.own);
    expect(alreadyHere(library, pack)).toBe("same");
    expect(alreadyHere(library, { ...pack, content: { ...pack.content, commentQuestions: ["New?"] } })).toBe("same-name");
    expect(alreadyHere(library, { ...pack, name: "Another" })).toBeNull();
    // An imported copy of a bundled template never gets its key.
    const rows = await db.select({ key: template.key }).from(template).where(eq(template.orgId, orgB));
    expect(rows.every((r) => r.key === null)).toBe(true);

    expect(await addTemplates(db, orgB, Array(MAX_OWN_TEMPLATES).fill(pack))).toEqual({ ok: false, reason: "full" });
    expect((await listLibrary(db, orgB)).filter((t) => t.own)).toHaveLength(library.length);
  });
});
