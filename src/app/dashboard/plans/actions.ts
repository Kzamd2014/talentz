"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import {
  addAction,
  addGoal,
  addPractitionerNote,
  createPlan,
  deleteAction,
  deleteGoal,
  deletePlan,
  issuePlanLink,
  NOTE_MAX,
  type PlanChange,
  setPlanStatus,
  updateAction,
  updateGoal,
  updatePlan,
} from "@/lib/data/dev-plans";
import { deleteCheckIn, recordCheckIn, setCheckInRhythm } from "@/lib/data/check-ins";
import { suggestActions } from "@/lib/data/suggestions";
import { suggestForNextStep } from "@/lib/data/ai-drafts";
import type { SuggestedAction } from "@/lib/dev-plans/suggested-actions";
import { isoDay, isRhythm } from "@/lib/dev-plans/check-ins";
import {
  type ActionField,
  type CheckInField,
  type GoalField,
  type PlanField,
  validateAction,
  validateCheckIn,
  validateGoal,
  validatePlan,
} from "@/lib/dev-plans/validate";
import { isDemo } from "@/lib/demo";
import { planLinkEmail, sendEmail } from "@/lib/email";
import { isPseudonymous } from "@/lib/data/pseudonyms";
import { isUuid } from "@/lib/ids";
import { planUrl } from "@/lib/invites/token";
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

export type LinkState = { error?: string; message?: string; url?: string };

/**
 * Give the person a new private link to their plan, by email or to copy and
 * send yourself. Any earlier link stops working. In the demo, emails are off.
 */
const ONLY_OWNERS_WHILE_PSEUDONYMOUS =
  "While pseudonymous mode is on, only an owner can make a link to the person's own page, because it shows their name.";

export async function sendPlanLinkAction(planId: string, how: "email" | "copy"): Promise<LinkState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(planId)) || (how !== "email" && how !== "copy")) return { error: PLAN_GONE };
  if (how === "email" && isDemo()) return { error: 'Emails are turned off in the demo. Use "Copy a link" instead to open the plan page yourself.' };
  // The person's own page and the email greet them by name, so in pseudonymous mode only an owner can hand out a link.
  const hidden = await isPseudonymous(getDb(), practitioner.orgId);
  if (hidden && practitioner.role !== "owner") return { error: ONLY_OWNERS_WHILE_PSEUDONYMOUS };
  const result = await issuePlanLink(getDb(), practitioner.orgId, planId, new Date(), how);
  if (!result.ok) return refusal(result, PLAN_GONE);
  revalidatePath(planPath(planId));
  const url = planUrl(result.token);
  if (how === "copy") return { url, message: "Here is a new link to send them. Any earlier link no longer works." };
  try {
    await sendEmail(planLinkEmail({ to: result.email, url, orgName: result.orgName, name: result.name }));
  } catch (error) {
    console.error("Could not send plan link email", error instanceof Error ? error.message : error);
    return { error: "The email couldn't be sent just now. Try again, or copy a link instead." };
  }
  // In pseudonymous mode the page doesn't show their email, so neither does this.
  const to = hidden ? "them" : result.email;
  return { message: `A new link was emailed to ${to}. Any earlier link no longer works.` };
}

export type NoteState = { error?: string; fieldErrors?: { text?: string }; message?: string; values?: { text: string } };

/** A check-in note from the practitioner. */
export async function addNoteAction(planId: string, _prev: NoteState, form: FormData): Promise<NoteState> {
  const practitioner = await requirePractitioner();
  const note = text(form, "text").trim();
  if (!isUuid(String(planId))) return { error: PLAN_GONE, values: { text: note } };
  if (!note) return { fieldErrors: { text: "Write a note first." }, values: { text: note } };
  if (note.length > NOTE_MAX) return { fieldErrors: { text: `Keep the note to ${NOTE_MAX} characters.` }, values: { text: note } };
  const result = await addPractitionerNote(getDb(), practitioner.orgId, planId, note);
  if (!result.ok) return { ...refusal(result, PLAN_GONE), values: { text: note } };
  revalidatePath(planPath(planId));
  return { message: "Note added." };
}

export type RhythmState = { error?: string; message?: string };

/** How often check-ins happen, which sets when reminders go out. */
export async function setRhythmAction(planId: string, _prev: RhythmState, form: FormData): Promise<RhythmState> {
  const practitioner = await requirePractitioner();
  const rhythm = text(form, "rhythm");
  if (!isUuid(String(planId))) return { error: PLAN_GONE };
  if (!isRhythm(rhythm)) return { error: "Choose how often to check in." };
  const result = await setCheckInRhythm(getDb(), practitioner.orgId, planId, rhythm, isoDay(new Date()));
  if (!result.ok) return { error: result.reason === "closed" ? CLOSED : PLAN_GONE };
  revalidatePath(planPath(planId));
  return { message: rhythm === "none" ? "Check-in reminders are off." : "Check-in rhythm saved." };
}

export type CheckInState = {
  error?: string;
  fieldErrors?: FieldErrors<CheckInField>;
  message?: string;
  values?: { heldOn: string; note: string; levels: Record<string, string> };
};

/** Record a check-in: its date, a note and the level agreed for each goal shown on the form. */
export async function recordCheckInAction(planId: string, goalIds: string[], _prev: CheckInState, form: FormData): Promise<CheckInState> {
  const practitioner = await requirePractitioner();
  const ids = Array.isArray(goalIds) ? goalIds.map(String).filter(isUuid) : [];
  const values = {
    heldOn: text(form, "heldOn"),
    note: text(form, "note"),
    levels: Object.fromEntries(ids.map((id) => [id, text(form, `level-${id}`)])),
  };
  if (!isUuid(String(planId))) return { error: PLAN_GONE, values };
  const today = isoDay(new Date());
  const checked = validateCheckIn(values, ids, today);
  if (!checked.ok) return { fieldErrors: checked.errors, values };
  const result = await recordCheckIn(getDb(), practitioner.orgId, planId, checked.checkIn, today);
  if (!result.ok) {
    const error =
      result.reason === "closed" ? CLOSED : result.reason === "goals-changed" ? "The plan's goals changed since this page opened. Reload the page and try again." : PLAN_GONE;
    return { error, values };
  }
  revalidatePath(planPath(planId));
  return { message: "Check-in recorded." };
}

/** Remove a check-in recorded by mistake. */
export async function deleteCheckInAction(planId: string, checkInId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(planId)) || !isUuid(String(checkInId))) return { error: GONE };
  const result = await deleteCheckIn(getDb(), practitioner.orgId, planId, checkInId, isoDay(new Date()));
  if (!result.ok) return { error: result.reason === "closed" ? CLOSED : GONE };
  revalidatePath(planPath(planId));
  return {};
}

export type SuggestState = { error?: string; source?: "ai" | "list"; actions?: SuggestedAction[]; notice?: string };

/** Suggested actions for a goal: from the AI provider if one is set up, otherwise from the bundled list. Nothing is saved. */
export async function suggestActionsAction(planId: string, goalId: string): Promise<SuggestState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(planId)) || !isUuid(String(goalId))) return { error: GONE };
  const result = await suggestActions(getDb(), practitioner.orgId, goalId);
  if (!result.ok) return { error: result.reason === "closed" ? CLOSED : GONE };
  return { source: result.source, actions: result.actions, notice: result.notice };
}

/** Add one suggested action to a goal, as "not started" with no due date; it can be changed afterwards. */
export async function addSuggestedActionAction(planId: string, goalId: string, action: SuggestedAction): Promise<{ error?: string; message?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(planId)) || !isUuid(String(goalId))) return { error: GONE };
  const checked = validateAction({ text: action?.text, kind: action?.kind, dueOn: "", status: "not_started" });
  if (!checked.ok) return { error: "This suggestion can't be added. Add the action yourself instead." };
  const result = await addAction(getDb(), practitioner.orgId, goalId, checked.action);
  if (!result.ok) return refusal(result);
  revalidatePath(planPath(String(planId)));
  return { message: `Added "${checked.action.text}". Use Change on it to set a due date or edit it.` };
}

export type StepSuggestionsState = { error?: string; actions?: SuggestedAction[]; source?: "ai" | "bundled"; notice?: string };

/** Ideas for carrying out a talent review's next step, to read before writing a goal. Not saved. */
export async function nextStepSuggestionsAction(planId: string, reviewId: string): Promise<StepSuggestionsState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(planId)) || !isUuid(String(reviewId))) return { error: PLAN_GONE };
  const got = await suggestForNextStep(getDb(), practitioner.orgId, planId, reviewId);
  if (!got.ok) return { error: PLAN_GONE };
  return { actions: got.actions, source: got.source, notice: got.notice };
}
