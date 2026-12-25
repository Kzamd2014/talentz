/**
 * Reruns: run an assessment again as a new round, to measure change. The new
 * round copies the sections, statements, open questions and targets, never
 * the people, links or answers.
 */
import { randomUUID } from "node:crypto";
import { and, asc, eq, isNotNull, ne } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, competency, invite, item } from "@/db/schema";
import { readRaterGroup } from "@/lib/feedback/groups";
import { addRaters } from "./feedback";
import { type ChangeRow, compareScores } from "@/lib/scoring/score";
import { getResults } from "./results";
import { copyTranslations } from "./translations";
import { type FeedbackGroupKey, get360Results } from "./feedback-results";

export type RerunResult = { ok: true; id: string; kind: "survey" | "feedback_360" } | { ok: false; reason: "not-found" | "draft" | "scheduled" };

/**
 * A 360 rerun is for the same person, and its raters are carried over as
 * unsent invites with their groups, to edit before sending. Raters whose
 * emails were deleted under the retention settings can't be carried over.
 */
export async function createRerun(db: Db, orgId: string, sourceId: string): Promise<RerunResult> {
  // Its next round already opens by itself: a second one would ask everyone twice.
  const [scheduled] = await db
    .select({ id: assessment.id })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.parentAssessmentId, sourceId), isNotNull(assessment.opensOn)))
    .limit(1);
  if (scheduled) return { ok: false, reason: "scheduled" };
  const result = await copyRound(db, orgId, sourceId);
  if (result.ok && result.kind === "feedback_360") {
    const raters = await db
      .select({ email: invite.email, group: invite.groupTag })
      .from(invite)
      .where(and(eq(invite.assessmentId, sourceId), ne(invite.email, "")))
      .orderBy(asc(invite.createdAt), asc(invite.email));
    const people = raters.flatMap((r, n) => {
      const group = r.group ? readRaterGroup(r.group) : null;
      return group ? [{ email: r.email, group, line: n + 1 }] : [];
    });
    if (people.length) await addRaters(db, orgId, result.id, people);
  }
  return result;
}

/** A new draft round with the same questions. Exported for scheduled rounds (schedule.ts). */
export async function copyRound(db: Db, orgId: string, sourceId: string): Promise<RerunResult> {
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
        language: source.language,
        status: "draft",
        round: source.round + 1,
        parentAssessmentId: source.id,
        // A new round of an assessment in a change belongs to the same change.
        changeId: source.changeId,
        // A 360 is run again for the same person.
        kind: source.kind,
        ongoing: source.ongoing,
        subjectPersonId: source.subjectPersonId,
      })
      .returning({ id: assessment.id });

    const comps = await tx
      .select()
      .from(competency)
      .where(eq(competency.assessmentId, source.id))
      .orderBy(asc(competency.position));
    // Ids made here, so all of them can be added in one go.
    const newIds = new Map(comps.map((c) => [c.id, crypto.randomUUID() as string]));
    if (comps.length) {
      await tx.insert(competency).values(
        comps.map((c) => ({
          id: newIds.get(c.id)!,
          assessmentId: created.id,
          name: c.name,
          description: c.description,
          targetLevel: c.targetLevel,
          position: c.position,
        })),
      );
    }

    const items = await tx.select().from(item).where(eq(item.assessmentId, source.id)).orderBy(asc(item.position));
    if (items.length) {
      const copies = items.map((i) => ({ ...i, newId: randomUUID() }));
      for (const i of copies) newIds.set(i.id, i.newId);
      await tx.insert(item).values(
        copies.map((i) => ({
          id: i.newId,
          assessmentId: created.id,
          competencyId: i.competencyId ? (newIds.get(i.competencyId) ?? null) : null,
          type: i.type,
          text: i.text,
          allowDontKnow: i.allowDontKnow,
          options: i.options,
          position: i.position,
        })),
      );
    }
    await copyTranslations(tx as unknown as Db, source.id, created.id, newIds);
    return { ok: true, id: created.id, kind: source.kind } as const;
  });
}

export type Comparison =
  | { state: "none" }
  | { state: "withheld"; round: number }
  | { state: "ready"; round: number; responses: number; overall: ChangeRow; rows: ChangeRow[]; /** Recommend scores the earlier round showed, by question. */ recommend?: Record<string, number> };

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
  const recommend = Object.fromEntries((before.extras ?? []).flatMap((q) => (q.type === "recommend" && q.state === "ready" ? [[q.text, q.score]] : [])));
  return {
    state: "ready",
    round: parent.round,
    responses: before.responses,
    ...compareScores(before.scores, after.scores),
    ...(Object.keys(recommend).length ? { recommend } : {}),
  };
}

export type FeedbackChangeSet = { key: "all" | FeedbackGroupKey | "self"; label: string; overall: ChangeRow; rows: ChangeRow[] };
export type FeedbackComparison =
  | { state: "none" }
  | { state: "withheld"; round: number }
  | {
      state: "ready";
      round: number;
      responses: number;
      /** All raters, then each group shown in both rounds, then the person's own view if they rated themselves both times. */
      sets: FeedbackChangeSet[];
      /** True when a group shown in one round wasn't shown in the other, so its change is left out. */
      groupsLeftOut: boolean;
    };

/**
 * Change since the earlier round of a 360, from get360Results only, so both
 * rounds have passed every 360 rule (floor, folding, subtraction, item floor)
 * before any figure is compared. A group's change shows only when the group
 * was shown on its own in both rounds; otherwise neither round's figure for
 * it is used. Each change is the difference of two figures that are already
 * shown, so it reveals nothing about a small group that the rounds don't.
 */
export async function get360Comparison(db: Db, orgId: string, assessmentId: string): Promise<FeedbackComparison> {
  const [current] = await db
    .select({ parentId: assessment.parentAssessmentId })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId), eq(assessment.kind, "feedback_360")));
  if (!current?.parentId) return { state: "none" };
  const [parent] = await db
    .select({ round: assessment.round })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, current.parentId), eq(assessment.kind, "feedback_360")));
  if (!parent) return { state: "none" };

  const [after, before] = await Promise.all([
    get360Results(db, orgId, assessmentId),
    get360Results(db, orgId, current.parentId),
  ]);
  if (after.state !== "ready" || before.state !== "ready") return { state: "withheld", round: parent.round };

  const sets: FeedbackChangeSet[] = [{ key: "all", label: "All raters", ...compareScores(before.all, after.all) }];
  const earlier = new Map(before.groups.map((g) => [g.key, g]));
  for (const g of after.groups) {
    const prev = earlier.get(g.key);
    if (prev) sets.push({ key: g.key, label: g.label, ...compareScores(prev.scores, g.scores) });
  }
  if (before.self && after.self) sets.push({ key: "self", label: "Own view", ...compareScores(before.self, after.self) });
  const both = sets.filter((s) => s.key !== "all" && s.key !== "self").length;
  return {
    state: "ready",
    round: parent.round,
    responses: before.responses,
    sets,
    groupsLeftOut: both < after.groups.length || both < before.groups.length,
  };
}
