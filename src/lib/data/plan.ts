/**
 * Action plans. A plan exists only for an assessment that has passed the
 * anonymity floor, because it is drafted from the results. Until the
 * practitioner saves one, they see a fresh draft built from the results.
 */
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import type { Db } from "@/db";
import { type ActionPlanContent, actionPlan, assessment, planActionProgress, template } from "@/db/schema";
import { passesFloor } from "@/lib/privacy/floor";
import { draftPlan, validatePlan } from "@/lib/plan/draft";
import { type PlanProgress, statusChanges, withIds } from "@/lib/plan/progress";
import { readProgress, syncProgress } from "./plan-progress";
import { visibleResponses } from "./response-data";
import { getResults } from "./results";

export type PlanView =
  | { state: "not-found" }
  | { state: "locked"; responses: number; needed: number }
  | { state: "ready"; name: string; plan: ActionPlanContent; progress: PlanProgress; saved: boolean; updatedAt: Date | null };

/** Suggestions from the assessment's template, by competency or theme name. */
export async function templateSuggestions(db: Db, orgId: string, assessmentId: string) {
  const [row] = await db
    .select({ content: template.content })
    .from(assessment)
    .innerJoin(template, eq(template.id, assessment.templateId))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  return new Map((row?.content.competencies ?? []).map((c) => [c.name, c.suggestions ?? []]));
}

/** With draft: true, always returns a fresh template draft, even if a plan is saved. */
export async function getPlan(db: Db, orgId: string, assessmentId: string, options: { draft?: boolean } = {}): Promise<PlanView> {
  const results = await getResults(db, orgId, assessmentId);
  if (results.state === "not-found") return results;
  if (results.state === "locked") return { state: "locked", responses: results.responses, needed: results.needed };

  const [saved] = options.draft ? [] : await db.select().from(actionPlan).where(eq(actionPlan.assessmentId, assessmentId));
  if (saved) {
    const progress = await readProgress(db, "action-plan", saved.id);
    return { state: "ready", name: results.name, plan: { items: withIds(saved.content.items) }, progress, saved: true, updatedAt: saved.updatedAt };
  }

  const suggestions = await templateSuggestions(db, orgId, assessmentId);
  return {
    state: "ready",
    name: results.name,
    plan: { items: withIds(draftPlan(results.scores.competencies, results.themes, suggestions).items) },
    progress: {},
    saved: false,
    updatedAt: null,
  };
}

export type SavedPlan = { id: string; assessmentId: string; name: string; items: ActionPlanContent["items"]; progress: PlanProgress };

/**
 * Every saved survey plan in the organization (or one survey's) that has passed the anonymity
 * floor, oldest survey first. Reads the plans only: working out each survey's
 * results takes seconds in a large organization, and counts as someone looking
 * at them, which can keep small groups hidden later (src/lib/privacy/history.ts).
 */
export async function listSavedPlans(db: Db, orgId: string, assessmentId?: string): Promise<SavedPlan[]> {
  const rows = await db
    .select({ id: actionPlan.id, assessmentId: assessment.id, name: assessment.name, content: actionPlan.content, responses: visibleResponses })
    .from(actionPlan)
    .innerJoin(assessment, eq(assessment.id, actionPlan.assessmentId))
    .where(and(eq(assessment.orgId, orgId), ne(assessment.kind, "feedback_360"), assessmentId ? eq(assessment.id, assessmentId) : undefined))
    .orderBy(asc(assessment.createdAt), asc(assessment.id));
  const plans = rows.filter((r) => passesFloor(r.responses));
  if (!plans.length) return [];
  const done = await db.select().from(planActionProgress).where(inArray(planActionProgress.actionPlanId, plans.map((p) => p.id)));
  const progress = new Map<string, PlanProgress>();
  for (const d of done) progress.set(d.actionPlanId!, { ...progress.get(d.actionPlanId!), [d.actionId]: { status: d.status, doneOn: d.doneOn } });
  return plans.map((p) => ({ id: p.id, assessmentId: p.assessmentId, name: p.name, items: withIds(p.content.items), progress: progress.get(p.id) ?? {} }));
}

export type SavePlanResult = { ok: true } | { ok: false; error: string };

/**
 * Save the practitioner's edited plan. Only after the anonymity floor is
 * passed. source records whether it started from an AI draft.
 */
export async function savePlan(
  db: Db,
  orgId: string,
  assessmentId: string,
  input: unknown,
  source: "template" | "ai" = "template",
): Promise<SavePlanResult> {
  const results = await getResults(db, orgId, assessmentId);
  if (results.state === "not-found") return { ok: false, error: "This assessment wasn't found." };
  if (results.state === "locked") return { ok: false, error: "An action plan can be made once 5 people have answered." };
  const check = validatePlan(input);
  if (!check.ok) return check;
  const content: ActionPlanContent = { items: check.plan.items.map((i) => ({ ...i, id: i.id ?? randomUUID() })) };
  await db.transaction(async (tx) => {
    const [plan] = await tx
      .insert(actionPlan)
      .values({ assessmentId, content, generatedBy: source })
      .onConflictDoUpdate({ target: actionPlan.assessmentId, set: { content, generatedBy: source, updatedAt: new Date() } })
      .returning({ id: actionPlan.id });
    await syncProgress(tx, "action-plan", plan.id, content.items.map((i) => i.id!), statusChanges(input));
  });
  return { ok: true };
}

/** Throw away the saved plan, so a fresh draft is shown. */
export async function resetPlan(db: Db, orgId: string, assessmentId: string): Promise<boolean> {
  const [owned] = await db
    .select({ id: assessment.id })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  if (!owned) return false;
  await db.delete(actionPlan).where(eq(actionPlan.assessmentId, assessmentId));
  return true;
}

/** The saved plan for the report, or null. Call only after getResults is ready. */
export async function getSavedPlan(db: Db, orgId: string, assessmentId: string) {
  const [row] = await db
    .select({ id: actionPlan.id, content: actionPlan.content, updatedAt: actionPlan.updatedAt })
    .from(actionPlan)
    .innerJoin(assessment, eq(assessment.id, actionPlan.assessmentId))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  if (!row) return null;
  return { content: { items: withIds(row.content.items) }, updatedAt: row.updatedAt, progress: await readProgress(db, "action-plan", row.id) };
}
