/**
 * listPlanActions gives every action in the organization's saved plans, across surveys and change
 * projects, and every message and training session planned for a change, for
 * the practitioners' Actions page. Survey plans go through
 * getPlan, so one under the anonymity floor is left out, and change plans
 * through getSavedChangePlan, which hides names in pseudonymous mode. Messages
 * and training show as typed, as on their own page.
 *
 * Actions managers agreed with their teams (team-actions.ts) are listed too.
 *
 * It includes actions about people on the private stakeholder map, marked as
 * such: never use it for managers, share links or files. Managers have their
 * own reader in team-changes.ts.
 */
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { actionPlan, assessment, change, changeComm, changePlan } from "@/db/schema";
import type { CommKind } from "@/lib/comms/validate";
import type { ActionStatus } from "@/lib/dev-plans/validate";
import { isUuid } from "@/lib/ids";
import { type PlanProgress } from "@/lib/plan/progress";
import { plainDay, TASK_PLANS } from "@/lib/tasks/file";
import { setCommDone } from "./change-comms";
import { getSavedChangePlan } from "./change-plan";
import { getPlan } from "./plan";
import { writeProgress } from "./plan-progress";
import { listTeamActions, setTeamActionStatusAsPractitioner } from "./team-actions";

/** Where an action comes from: a saved plan, a change's messages and training, or what a manager agreed with their team. */
export const ACTION_SOURCES = [...TASK_PLANS, "comms", "team-action"] as const;
export type ActionSource = (typeof ACTION_SOURCES)[number];

export type PlanAction = {
  id: string;
  title: string;
  owner: string | null;
  /** The due date, or null when there is none or only a phrase. */
  dueOn: string | null;
  duePhrase: string | null;
  status: ActionStatus;
  doneOn: string | null;
  /** About someone on the stakeholder map. */
  aboutStakeholder: boolean;
  /** Set for a planned message or training session, which is only ever done or not; `owner` is who gives it. */
  comm?: { kind: CommKind; audience: string };
  /** The survey or change project the action came from. A "team-action" has its survey here. */
  source: { kind: ActionSource; id: string; name: string };
};

type Item = { id?: string; title: string; owner?: string; due?: string; stakeholder?: boolean };

function toAction(item: Item, progress: PlanProgress, source: PlanAction["source"]): PlanAction {
  const dueOn = plainDay(item.due);
  const mine = progress[item.id!];
  return {
    id: item.id!,
    title: item.title,
    owner: item.owner ?? null,
    dueOn,
    duePhrase: dueOn ? null : (item.due ?? null),
    status: mine?.status ?? "not_started",
    doneOn: mine?.doneOn ?? null,
    aboutStakeholder: item.stakeholder === true,
    source,
  };
}

const byDue = (a: PlanAction, b: PlanAction) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999") || a.source.name.localeCompare(b.source.name);

/** Soonest due first; actions with no date last, in plan order. */
export async function listPlanActions(db: Db, orgId: string): Promise<PlanAction[]> {
  const [surveys, changes, comms, agreed] = await Promise.all([
    db
      .select({ id: assessment.id })
      .from(actionPlan)
      .innerJoin(assessment, eq(assessment.id, actionPlan.assessmentId))
      .where(eq(assessment.orgId, orgId))
      .orderBy(asc(assessment.createdAt)),
    db
      .select({ id: change.id, name: change.name })
      .from(changePlan)
      .innerJoin(change, eq(change.id, changePlan.changeId))
      .where(eq(change.orgId, orgId))
      .orderBy(asc(change.createdAt)),
    db
      .select({
        id: changeComm.id,
        kind: changeComm.kind,
        audience: changeComm.audience,
        title: changeComm.title,
        sender: changeComm.sender,
        onDate: changeComm.onDate,
        doneOn: changeComm.doneOn,
        changeId: change.id,
        changeName: change.name,
      })
      .from(changeComm)
      .innerJoin(change, eq(change.id, changeComm.changeId))
      .where(and(eq(changeComm.orgId, orgId), eq(change.orgId, orgId)))
      .orderBy(asc(change.createdAt), asc(changeComm.createdAt)),
    listTeamActions(db, orgId),
  ]);
  const lists = await Promise.all([
    ...surveys.map(async ({ id }) => {
      const view = await getPlan(db, orgId, id);
      if (view.state !== "ready" || !view.saved) return [];
      return view.plan.items.map((i) => toAction(i, view.progress, { kind: "action-plan", id, name: view.name }));
    }),
    ...changes.map(async ({ id, name }) => {
      const saved = await getSavedChangePlan(db, orgId, id);
      return (saved?.content.items ?? []).map((i) => toAction(i, saved!.progress, { kind: "change-plan", id, name }));
    }),
  ]);
  const teams = agreed.map(
    (a): PlanAction => ({
      id: a.id,
      title: a.title,
      owner: `Manager of ${a.team.name}`,
      dueOn: a.dueOn,
      duePhrase: null,
      status: a.status,
      doneOn: a.doneOn,
      aboutStakeholder: false,
      source: { kind: "team-action", ...a.survey },
    }),
  );
  const planned = comms.map(
    (c): PlanAction => ({
      id: c.id,
      title: c.title,
      owner: c.sender,
      dueOn: c.onDate,
      duePhrase: null,
      status: c.doneOn ? "done" : "not_started",
      doneOn: c.doneOn,
      aboutStakeholder: false,
      comm: { kind: c.kind, audience: c.audience },
      source: { kind: "comms", id: c.changeId, name: c.changeName },
    }),
  );
  return [...lists.flat(), ...planned, ...teams].sort(byDue);
}

/** Set one action's status. `sourceId` is the survey's or the change's id. False when the action isn't in a plan of the organization's. */
export async function setActionStatus(db: Db, orgId: string, kind: ActionSource, sourceId: string, actionId: string, status: ActionStatus): Promise<boolean> {
  if (kind === "team-action") return isUuid(actionId) && setTeamActionStatusAsPractitioner(db, orgId, actionId, status);
  if (kind === "comms") return isUuid(actionId) && status !== "in_progress" && setCommDone(db, orgId, sourceId, actionId, status === "done");
  let items: Item[] = [];
  let planId: string | undefined;
  if (kind === "action-plan") {
    const view = await getPlan(db, orgId, sourceId);
    if (view.state !== "ready" || !view.saved) return false;
    items = view.plan.items;
    [{ id: planId } = { id: undefined }] = await db.select({ id: actionPlan.id }).from(actionPlan).where(eq(actionPlan.assessmentId, sourceId));
  } else {
    items = (await getSavedChangePlan(db, orgId, sourceId))?.content.items ?? [];
    [{ id: planId } = { id: undefined }] = await db
      .select({ id: changePlan.id })
      .from(changePlan)
      .innerJoin(change, eq(change.id, changePlan.changeId))
      .where(and(eq(change.orgId, orgId), eq(changePlan.changeId, sourceId)));
  }
  if (!planId || !items.some((i) => i.id === actionId)) return false;
  await writeProgress(db, kind, planId, new Map([[actionId, status]]));
  return true;
}
