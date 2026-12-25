/**
 * What a plan may put in another tool. Only a saved plan goes, so someone has
 * read it first, and an action plan stays behind the anonymity floor (getPlan).
 *
 * A task tool is often open to the whole team, so actions about people on the
 * private stakeholder map are always left out, tagged or named, even when the
 * change report includes the map: that choice was made for leaders only.
 */
import type { Db } from "@/db";
import { STAGE_WORDS } from "@/lib/changes/plan";
import type { Task, TaskPlan } from "@/lib/tasks/file";
import { getSavedChangePlan } from "./change-plan";
import { reportPlan } from "./change-report";
import { getPlan } from "./plan";
import { listStakeholders } from "./stakeholders";

export type PlanTasks = { tasks: Task[]; leftOut: number };

/** Null when there is no saved plan, or it isn't the organization's. */
export async function planTasks(db: Db, orgId: string, kind: TaskPlan, id: string): Promise<PlanTasks | null> {
  if (kind === "action-plan") {
    const view = await getPlan(db, orgId, id);
    return view.state === "ready" && view.saved ? { tasks: view.plan.items, leftOut: 0 } : null;
  }
  const [saved, map] = await Promise.all([getSavedChangePlan(db, orgId, id), listStakeholders(db, orgId, id)]);
  if (!saved || !map) return null;
  const { content, leftOut } = reportPlan(saved, false, map.map((s) => s.name));
  return { tasks: content.items.map(({ stage, title, detail, owner, due }) => ({ title, ...(detail && { detail }), ...(owner && { owner }), ...(due && { due }), stage: STAGE_WORDS[stage] })), leftOut };
}
