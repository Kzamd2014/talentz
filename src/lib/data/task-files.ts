/**
 * What a plan may put in another tool. Only a saved plan goes, and an action
 * plan stays behind the anonymity floor (getPlan). A drafted detail loses any
 * comment count under the floor, as it does in reports.
 *
 * A task tool is often open to the whole team, so an action is left out when it
 * is marked as about someone on the private stakeholder map, or uses any of
 * their name or code, even when the change report includes the map: that choice
 * was made for leaders only.
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { stakeholder } from "@/db/schema";
import { STAGE_WORDS } from "@/lib/changes/plan";
import { detailForLeaders } from "@/lib/plan/leaders";
import type { Task, TaskPlan } from "@/lib/tasks/file";
import { getSavedChangePlan } from "./change-plan";
import { getPlan } from "./plan";
import { mentionsStakeholder } from "./team-changes";

/** `leftOut` holds the titles left out, for the practitioner's own page only. */
export type PlanTasks = { tasks: Task[]; leftOut: string[] };

/** Only what someone typed: an action's id stays here. */
const taskText = ({ title, detail, owner, due }: Task): Task => ({ title, ...(detail ? { detail: detailForLeaders(detail) } : {}), ...(owner ? { owner } : {}), ...(due ? { due } : {}) });

/** Null when there is no saved plan, or it isn't the organization's. */
export async function planTasks(db: Db, orgId: string, kind: TaskPlan, id: string): Promise<PlanTasks | null> {
  if (kind === "action-plan") {
    const view = await getPlan(db, orgId, id);
    return view.state === "ready" && view.saved ? { tasks: view.plan.items.map(taskText), leftOut: [] } : null;
  }
  const [saved, map] = await Promise.all([
    getSavedChangePlan(db, orgId, id),
    // Real names and codes both, whichever the pages show.
    db.select({ name: stakeholder.name, code: stakeholder.code }).from(stakeholder).where(and(eq(stakeholder.orgId, orgId), eq(stakeholder.changeId, id))),
  ]);
  if (!saved) return null;
  const tasks: Task[] = [];
  const leftOut: string[] = [];
  for (const { stage, stakeholder: aboutSomeone, ...item } of saved.content.items) {
    const text = [item.title, item.detail, item.owner, item.due].filter(Boolean).join(" ");
    if (aboutSomeone || mentionsStakeholder(text, map)) leftOut.push(item.title);
    else tasks.push({ ...taskText(item), stage: STAGE_WORDS[stage] });
  }
  return { tasks, leftOut };
}
