/**
 * Reruns: run an assessment again as a new round, to measure change. The new
 * round copies the sections, statements, open questions and targets, never
 * the people, links or answers.
 */
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, competency, item } from "@/db/schema";
import { type ChangeRow, compareScores } from "@/lib/scoring/score";
import { getResults } from "./results";

export type RerunResult = { ok: true; id: string } | { ok: false; reason: "not-found" | "draft" };

export async function createRerun(db: Db, orgId: string, sourceId: string): Promise<RerunResult> {
  return db.transaction(async (tx) => {
    const [source] = await tx
      .select()
      .from(assessment)
      .where(and(eq(assessment.orgId, orgId), eq(assessment.id, sourceId)));
    if (!source) return { ok: false, reason: "not-found" } as const;
    // A draft has never run, so there is nothing to compare against yet.
    if (source.status === "draft") return { ok: false, reason: "draft" } as const;

    const [created] = await tx
      .insert(assessment)
      .values({
        orgId,
        templateId: source.templateId,
        name: source.name,
        status: "draft",
        round: source.round + 1,
        parentAssessmentId: source.id,
        // A new round of an assessment in a change belongs to the same change.
        changeId: source.changeId,
      })
      .returning({ id: assessment.id });

    const comps = await tx
      .select()
      .from(competency)
      .where(eq(competency.assessmentId, source.id))
      .orderBy(asc(competency.position));
    const newIds = new Map<string, string>();
    for (const c of comps) {
      const [row] = await tx
        .insert(competency)
        .values({
          assessmentId: created.id,
          name: c.name,
          description: c.description,
          targetLevel: c.targetLevel,
          position: c.position,
        })
        .returning({ id: competency.id });
      newIds.set(c.id, row.id);
    }

    const items = await tx.select().from(item).where(eq(item.assessmentId, source.id)).orderBy(asc(item.position));
    if (items.length) {
      await tx.insert(item).values(
        items.map((i) => ({
          assessmentId: created.id,
          competencyId: i.competencyId ? (newIds.get(i.competencyId) ?? null) : null,
          type: i.type,
          text: i.text,
          allowDontKnow: i.allowDontKnow,
          position: i.position,
        })),
      );
    }
    return { ok: true, id: created.id } as const;
  });
}

export type Comparison =
  | { state: "none" }
  | { state: "withheld"; round: number }
  | { state: "ready"; round: number; responses: number; overall: ChangeRow; rows: ChangeRow[] };

/**
 * Change since the earlier round. Both rounds must pass the anonymity floor
 * (getResults enforces it); otherwise no figures are returned at all.
 */
export async function getComparison(db: Db, orgId: string, assessmentId: string): Promise<Comparison> {
  const [current] = await db
    .select({ parentId: assessment.parentAssessmentId })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  if (!current?.parentId) return { state: "none" };
  const [parent] = await db
    .select({ round: assessment.round })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, current.parentId)));
  if (!parent) return { state: "none" };

  const [after, before] = await Promise.all([
    getResults(db, orgId, assessmentId),
    getResults(db, orgId, current.parentId),
  ]);
  if (after.state !== "ready" || before.state !== "ready") return { state: "withheld", round: parent.round };
  return { state: "ready", round: parent.round, responses: before.responses, ...compareScores(before.scores, after.scores) };
}
