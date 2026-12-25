/**
 * The status of each action in a saved plan. It is stored apart from the
 * plan's text, so someone saving an edited plan can't undo a status another
 * person set in the meantime. These functions take a plan's own id: callers
 * check first that the plan is the organization's.
 */
import { and, eq, notInArray, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { planActionProgress } from "@/db/schema";
import { isoDay } from "@/lib/dev-plans/check-ins";
import type { ActionStatus } from "@/lib/dev-plans/validate";
import type { PlanProgress } from "@/lib/plan/progress";
import type { TaskPlan } from "@/lib/tasks/file";

type Tx = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

const COLUMNS = { "action-plan": planActionProgress.actionPlanId, "change-plan": planActionProgress.changePlanId } as const;
const KEYS = { "action-plan": "actionPlanId", "change-plan": "changePlanId" } as const;

export async function readProgress(db: Tx, kind: TaskPlan, planId: string): Promise<PlanProgress> {
  const rows = await db.select().from(planActionProgress).where(eq(COLUMNS[kind], planId));
  return Object.fromEntries(rows.map((r) => [r.actionId, { status: r.status, doneOn: r.doneOn }]));
}

export async function writeProgress(db: Tx, kind: TaskPlan, planId: string, changes: Map<string, ActionStatus>, now = new Date()) {
  const today = isoDay(now);
  for (const [actionId, status] of changes) {
    const doneOn = status === "done" ? today : null;
    await db
      .insert(planActionProgress)
      .values({ [KEYS[kind]]: planId, actionId, status, doneOn })
      .onConflictDoUpdate({
        target: [COLUMNS[kind], planActionProgress.actionId],
        // Marking a finished action done again keeps the day it was finished.
        set: { status, doneOn: status === "done" ? sql`coalesce(${planActionProgress.doneOn}, ${today}::date)` : null, updatedAt: now },
      });
  }
}

/** After a plan is saved: store the changed statuses and forget the ones of removed actions. */
export async function syncProgress(db: Tx, kind: TaskPlan, planId: string, ids: string[], changes: Map<string, ActionStatus>) {
  await db.delete(planActionProgress).where(and(eq(COLUMNS[kind], planId), ids.length ? notInArray(planActionProgress.actionId, ids) : undefined));
  await writeProgress(db, kind, planId, new Map([...changes].filter(([id]) => ids.includes(id))));
}
