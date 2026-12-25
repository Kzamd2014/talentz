/**
 * Reports as PowerPoint files a leader can be shown. Every figure comes from
 * the readers the reports use; nothing here reads responses. The survey deck
 * takes the leaders' cut of the results (sharedFigures), because a file gets
 * passed on: no comments, quotes or statement figures, and theme counts only
 * from 5.
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment } from "@/db/schema";
import { detailForLeaders } from "@/lib/plan/leaders";
import { type PlanProgress, dueWords, progressWords } from "@/lib/plan/progress";
import type { Action } from "@/lib/slides/parts";
import { pptx } from "@/lib/slides/pptx";
import { resultsDeck } from "@/lib/slides/results-deck";
import { getSavedPlan } from "./plan";
import { usesPublishedQuestions } from "./question-source";
import { getResults } from "./results";
import { sharedFigures } from "./shares";

export type SlideFile = { name: string; file: Buffer };

/** Plan actions as a slide shows them: dates and status in words, no comment counts under 5. */
function slideActions(plan: { content: { items: (Action & { id?: string })[] }; progress: PlanProgress } | null): Action[] {
  return (plan?.content.items ?? []).map((i) => ({
    title: i.title,
    detail: i.detail && detailForLeaders(i.detail),
    owner: i.owner,
    due: i.due && dueWords(i.due),
    status: progressWords(plan!.progress[i.id ?? ""]),
  }));
}

/** Null when there are no results to show: not the organization's, a 360, or fewer than 5 responses. */
export async function getResultsDeck(db: Db, orgId: string, orgName: string, assessmentId: string): Promise<SlideFile | null> {
  const results = await getResults(db, orgId, assessmentId);
  if (results.state !== "ready") return null;
  const [row] = await db
    .select({ round: assessment.round })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  if (!row) return null;
  const [figures, plan, publishedQuestions] = await Promise.all([
    sharedFigures(db, orgId, assessmentId, row.round, results),
    getSavedPlan(db, orgId, assessmentId),
    usesPublishedQuestions(db, orgId, assessmentId),
  ]);
  return {
    name: figures.name,
    file: pptx(resultsDeck({ ...figures, orgName, plan: slideActions(plan), publishedQuestions })),
  };
}
