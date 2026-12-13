"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import {
  addAction,
  addGoal,
  createPlan,
  deleteAction,
  deleteGoal,
  deletePlan,
  type PlanChange,
  setPlanStatus,
  updateAction,
  updateGoal,
  updatePlan,
} from "@/lib/data/dev-plans";
import { type ActionField, type GoalField, type PlanField, validateAction, validateGoal, validatePlan } from "@/lib/dev-plans/validate";
import { isUuid } from "@/lib/ids";
import type { FieldErrors } from "@/lib/people/validate";

const PATH = "/dashboard/plans";

export type PlanFormState<F extends string> = {
  error?: string;
  fieldErrors?: FieldErrors<F>;
  /** What was typed, so a refused form keeps it. */
  values?: Partial<Record<F | "customCompetency", string>>;
  message?: string;
};
export type PlanDetailsState = PlanFormState<PlanField>;
export type GoalFormState = PlanFormState<GoalField>;
export type ActionFormState = PlanFormState<ActionField>;

const text = (form: FormData, key: string) => (typeof form.get(key) === "string" ? String(form.get(key)) : "");

const PLAN_GONE = "This plan no longer exists. Reload the page.";
const GONE = "This part of the plan no longer exists. Reload the page.";
const CLOSED = "This plan is closed. Reopen it to make changes.";

function refusal(result: Exclude<PlanChange, { ok: true }>, gone = GONE) {
  return { error: result.reason === "closed" ? CLOSED : gone };
}

const planPath = (planId: string) => `${PATH}/${planId}`;

/** Start a plan for someone on the people list, then open it. */
export async function createPlanAction(personId: string, _prev: PlanDetailsState, form: FormData): Promise<PlanDetailsState> {
  const practitioner = await requirePractitioner();
  const values = { title: text(form, "title"), reviewOn: text(form, "reviewOn") };
  if (!isUuid(String(personId))) return { error: "This person is no longer on the list. Reload the page.", values };
  const checked = validatePlan(values);
  if (!checked.ok) return { fieldErrors: checked.errors, values };
  const id = await createPlan(getDb(), practitioner.orgId, personId, checked.plan);
  if (!id) return { error: "This person is no longer on the list. Reload the page.", values };
  revalidatePath(PATH);
  redirect(planPath(id));
}

export async function updatePlanAction(planId: string, _prev: PlanDetailsState, form: FormData): Promise<PlanDetailsState> {
  const practitioner = await requirePractitioner();
  const values = { title: text(form, "title"), reviewOn: text(form, "reviewOn") };
  if (!isUuid(String(planId))) return { error: PLAN_GONE, values };
  const checked = validatePlan(values);
  if (!checked.ok) return { fieldErrors: checked.errors, values };
  const result = await updatePlan(getDb(), practitioner.orgId, planId, checked.plan);
  if (!result.ok) return { ...refusal(result, PLAN_GONE), values };
  revalidatePath(planPath(planId));
  return { message: "Plan details saved." };
}

/** Close or reopen a plan. */
export async function setPlanStatusAction(planId: string, change: "close" | "reopen"): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(planId)) || (change !== "close" && change !== "reopen")) return { error: PLAN_GONE };
  const result = await setPlanStatus(getDb(), practitioner.orgId, planId, change);
  if (result === "not-found") return { error: PLAN_GONE };
  if (result === "not-allowed") return { error: "That can't be done right now. Reload the page." };
  revalidatePath(planPath(planId));
  revalidatePath(PATH);
  return {};
}

export async function deletePlanAction(planId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(planId)) || !(await deletePlan(getDb(), practitioner.orgId, planId))) return { error: PLAN_GONE };
  revalidatePath(PATH);
  redirect(`${PATH}?done=plan-deleted`);
}

function goalValues(form: FormData) {
  return {
    competency: text(form, "competency"),
    customCompetency: text(form, "customCompetency"),
    currentLevel: text(form, "currentLevel"),
    targetLevel: text(form, "targetLevel"),
    why: text(form, "why"),
  };
}

export async function addGoalAction(planId: string, _prev: GoalFormState, form: FormData): Promise<GoalFormState> {
  const practitioner = await requirePractitioner();
  const values = goalValues(form);
  if (!isUuid(String(planId))) return { error: PLAN_GONE, values };
  const checked = validateGoal(values);
  if (!checked.ok) return { fieldErrors: checked.errors, values };
  const result = await addGoal(getDb(), practitioner.orgId, planId, checked.goal);
  if (!result.ok) return { ...refusal(result, PLAN_GONE), values };
  revalidatePath(planPath(planId));
  return { message: `${checked.goal.competency} was added.` };
}

export async function updateGoalAction(planId: string, goalId: string, _prev: GoalFormState, form: FormData): Promise<GoalFormState> {
  const practitioner = await requirePractitioner();
  const values = goalValues(form);
  if (!isUuid(String(goalId))) return { error: GONE, values };
  const checked = validateGoal(values);
  if (!checked.ok) return { fieldErrors: checked.errors, values };
  const result = await updateGoal(getDb(), practitioner.orgId, goalId, checked.goal);
  if (!result.ok) return { ...refusal(result), values };
  revalidatePath(planPath(String(planId)));
  return { message: "Goal saved." };
}

export async function deleteGoalAction(planId: string, goalId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(goalId))) return { error: GONE };
  const result = await deleteGoal(getDb(), practitioner.orgId, goalId);
  if (!result.ok) return refusal(result);
  revalidatePath(planPath(String(planId)));
  return {};
}

function actionValues(form: FormData) {
  return { text: text(form, "text"), kind: text(form, "kind"), dueOn: text(form, "dueOn"), status: text(form, "status") };
}

export async function addActionAction(planId: string, goalId: string, _prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const practitioner = await requirePractitioner();
  const values = actionValues(form);
  if (!isUuid(String(goalId))) return { error: GONE, values };
  const checked = validateAction(values);
  if (!checked.ok) return { fieldErrors: checked.errors, values };
  const result = await addAction(getDb(), practitioner.orgId, goalId, checked.action);
  if (!result.ok) return { ...refusal(result), values };
  revalidatePath(planPath(String(planId)));
  return { message: `"${checked.action.text}" was added.` };
}

export async function updateActionAction(planId: string, actionId: string, _prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const practitioner = await requirePractitioner();
  const values = actionValues(form);
  if (!isUuid(String(actionId))) return { error: GONE, values };
  const checked = validateAction(values);
  if (!checked.ok) return { fieldErrors: checked.errors, values };
  const result = await updateAction(getDb(), practitioner.orgId, actionId, checked.action);
  if (!result.ok) return { ...refusal(result), values };
  revalidatePath(planPath(String(planId)));
  return { message: "Action saved." };
}

export async function deleteActionAction(planId: string, actionId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(actionId))) return { error: GONE };
  const result = await deleteAction(getDb(), practitioner.orgId, actionId);
  if (!result.ok) return refusal(result);
  revalidatePath(planPath(String(planId)));
  return {};
}
