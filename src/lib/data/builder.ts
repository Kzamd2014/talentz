/**
 * Creating and editing assessments. Like every data function, each one takes
 * the practitioner's organization id and only touches that organization's rows.
 */
import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, competency, item, template, type ExtraQuestion, type TemplateContent } from "@/db/schema";
import type { AssessmentDraft } from "@/lib/builder/draft";
import { type LanguageCode, toLanguage } from "@/lib/i18n/languages";

/** Templates a practitioner can start from: bundled ones plus their own. */
export async function listTemplates(db: Db, orgId: string) {
  return db
    .select({
      id: template.id,
      key: template.key,
      name: template.name,
      description: template.description,
      kind: template.kind,
      license: template.license,
      own: sql<boolean>`${template.orgId} is not null`,
      /** "360" for 360 feedback sets; team surveys don't offer them. */
      audience: sql<"team" | "360">`coalesce(${template.content}->>'audience', 'team')`,
    })
    .from(template)
    .where(or(isNull(template.orgId), eq(template.orgId, orgId)))
    .orderBy(asc(template.name));
}

/**
 * Create a draft assessment, copying everything from the template (or
 * starting blank when templateId is null). Returns the new id, or null if
 * the template isn't available to this organization.
 */
export async function createAssessment(
  db: Db,
  orgId: string,
  templateId: string | null,
  name: string,
  /** For 360 feedback (Release 4): the person it is about, already checked to be in this organization. */
  feedback?: { subjectPersonId: string },
): Promise<string | null> {
  return db.transaction(async (tx) => {
    let content = null;
    if (templateId) {
      const [t] = await tx
        .select()
        .from(template)
        .where(
          and(
            eq(template.id, templateId),
            or(isNull(template.orgId), eq(template.orgId, orgId)),
          ),
        );
      if (!t) return null;
      // A 360 set names one person; a team survey doesn't.
      const is360 = t.content.audience === "360";
      if (is360 !== Boolean(feedback)) return null;
      content = t.content;
    }

    const [created] = await tx
      .insert(assessment)
      .values({
        orgId,
        templateId,
        name,
        status: "draft",
        ongoing: !feedback && content?.ongoing === true,
        ...(feedback ? { kind: "feedback_360" as const, subjectPersonId: feedback.subjectPersonId } : {}),
      })
      .returning({ id: assessment.id });

    if (content) await insertContent(tx, created.id, content);
    return created.id;
  });
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Write a template's sections, statements and open questions into a new, empty assessment. */
export async function insertContent(tx: Tx, assessmentId: string, content: TemplateContent) {
  let position = 0;
  const comps = content.competencies.length
    ? await tx
        .insert(competency)
        .values(
          content.competencies.map((c, index) => ({
            assessmentId,
            name: c.name,
            description: c.description ?? null,
            targetLevel: c.targetLevel === undefined ? null : String(c.targetLevel),
            position: index,
          })),
        )
        .returning({ id: competency.id, position: competency.position })
    : [];
  const idAt = new Map(comps.map((c) => [c.position, c.id]));
  const items = [
    ...content.competencies.flatMap((c, index) =>
      c.items.map((it) => ({
        assessmentId,
        competencyId: idAt.get(index)!,
        type: "rating" as const,
        text: it.text,
        allowDontKnow: it.allowDontKnow ?? true,
        position: position++,
      })),
    ),
    ...(content.audience === "360" ? [] : (content.extraQuestions ?? [])).map((q) => ({
      assessmentId,
      competencyId: null,
      type: q.type,
      text: q.text,
      allowDontKnow: true,
      options: q.type === "choice" ? q.options : null,
      position: position++,
    })),
    ...content.commentQuestions.map((text) => ({
      assessmentId,
      competencyId: null,
      type: "comment" as const,
      text,
      allowDontKnow: false,
      position: position++,
    })),
  ];
  if (items.length) await tx.insert(item).values(items);
}

export type AssessmentForBuilder = {
  id: string;
  status: "draft" | "open" | "closed";
  kind: "survey" | "feedback_360";
  language: LanguageCode;
  templateName: string | null;
  draft: AssessmentDraft;
};

/** An assessment in the builder's shape, or null if not in this organization. */
export async function getAssessmentForBuilder(
  db: Db,
  orgId: string,
  id: string,
): Promise<AssessmentForBuilder | null> {
  const [a] = await db
    .select({
      id: assessment.id,
      name: assessment.name,
      status: assessment.status,
      kind: assessment.kind,
      language: assessment.language,
      templateName: template.name,
    })
    .from(assessment)
    .leftJoin(template, eq(template.id, assessment.templateId))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, id)));
  if (!a) return null;

  const comps = await db
    .select()
    .from(competency)
    .where(eq(competency.assessmentId, id))
    .orderBy(asc(competency.position));
  const items = await db
    .select()
    .from(item)
    .where(eq(item.assessmentId, id))
    .orderBy(asc(item.position));

  return {
    id: a.id,
    status: a.status,
    kind: a.kind,
    language: toLanguage(a.language),
    templateName: a.templateName,
    draft: {
      name: a.name,
      competencies: comps.map((c) => ({
        id: c.id,
        name: c.name,
        description: c.description ?? "",
        targetLevel: c.targetLevel === null ? null : Number(c.targetLevel),
        items: items
          .filter((i) => i.competencyId === c.id && i.type === "rating")
          .map((i) => ({ id: i.id, text: i.text, allowDontKnow: i.allowDontKnow })),
      })),
      extraQuestions: items.flatMap((i) => (i.type === "recommend" || i.type === "choice" ? [{ id: i.id, type: i.type, text: i.text, options: i.options ?? [] }] : [])),
      commentQuestions: items
        .filter((i) => i.type === "comment")
        .map((i) => ({ id: i.id, text: i.text })),
    },
  };
}

/** A draft's recommend and choice questions, as a template holds them. */
export const draftExtras = (draft: AssessmentDraft): ExtraQuestion[] =>
  draft.extraQuestions.map(({ type, text, options }) => (type === "choice" ? { type, text, options } : { type, text }));

export type SaveResult = "saved" | "not-found" | "not-draft" | "not-for-360";

/**
 * Replace a draft assessment's name, sections and questions with a validated
 * draft. Only drafts can be edited: once responses come in, questions are fixed.
 */
export async function saveDraft(
  db: Db,
  orgId: string,
  id: string,
  draft: AssessmentDraft,
): Promise<SaveResult> {
  return db.transaction(async (tx) => {
    const [a] = await tx
      .select({ status: assessment.status, kind: assessment.kind })
      .from(assessment)
      .where(and(eq(assessment.orgId, orgId), eq(assessment.id, id)))
      .for("update");
    if (!a) return "not-found";
    if (a.status !== "draft") return "not-draft";
    // A 360 has its own rules for who sees what, and none for these questions.
    if (a.kind === "feedback_360" && draft.extraQuestions.length) return "not-for-360";

    await tx.update(assessment).set({ name: draft.name }).where(eq(assessment.id, id));
    // Drafts have no answers yet, so sections and questions are simply replaced.
    // Ids from the browser are only reused when they already belong to this
    // assessment; anything else gets a fresh id.
    const ownCompetencyIds = new Set(
      (await tx.select({ id: competency.id }).from(competency).where(eq(competency.assessmentId, id))).map((r) => r.id),
    );
    const ownItemIds = new Set(
      (await tx.select({ id: item.id }).from(item).where(eq(item.assessmentId, id))).map((r) => r.id),
    );
    await tx.delete(item).where(eq(item.assessmentId, id));
    await tx.delete(competency).where(eq(competency.assessmentId, id));

    const keep = (candidate: string, own: Set<string>) => (own.has(candidate) ? candidate : randomUUID());

    let position = 0;
    for (const [index, c] of draft.competencies.entries()) {
      const competencyId = keep(c.id, ownCompetencyIds);
      await tx.insert(competency).values({
        id: competencyId,
        assessmentId: id,
        name: c.name,
        description: c.description || null,
        targetLevel: c.targetLevel === null ? null : String(c.targetLevel),
        position: index,
      });
      if (c.items.length) {
        await tx.insert(item).values(
          c.items.map((it) => ({
            id: keep(it.id, ownItemIds),
            assessmentId: id,
            competencyId,
            type: "rating" as const,
            text: it.text,
            allowDontKnow: it.allowDontKnow,
            position: position++,
          })),
        );
      }
    }
    if (draft.extraQuestions.length) {
      await tx.insert(item).values(
        draft.extraQuestions.map((q) => ({
          id: keep(q.id, ownItemIds),
          assessmentId: id,
          type: q.type,
          text: q.text,
          allowDontKnow: true,
          options: q.type === "choice" ? q.options : null,
          position: position++,
        })),
      );
    }
    if (draft.commentQuestions.length) {
      await tx.insert(item).values(
        draft.commentQuestions.map((q) => ({
          id: keep(q.id, ownItemIds),
          assessmentId: id,
          type: "comment" as const,
          text: q.text,
          allowDontKnow: false,
          position: position++,
        })),
      );
    }
    return "saved";
  });
}
