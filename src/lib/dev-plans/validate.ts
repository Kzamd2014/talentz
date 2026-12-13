/**
 * Checks for development plans, goals and actions. Pure functions; no database.
 * Levels use the same 1-5 scale as surveys; whole numbers only.
 */
import type { FieldErrors } from "@/lib/people/validate";

export const PLAN_LIMITS = { title: 120, competency: 120, why: 1000, action: 300 } as const;

export const ACTION_KINDS = ["on_the_job", "with_others", "learning"] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];
export const ACTION_KIND_LABELS: Record<ActionKind, string> = {
  on_the_job: "On the job",
  with_others: "With other people",
  learning: "Learning",
};

export const ACTION_STATUSES = ["not_started", "in_progress", "done"] as const;
export type ActionStatus = (typeof ACTION_STATUSES)[number];
export const ACTION_STATUS_LABELS: Record<ActionStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  done: "Done",
};

export const LEVELS = [1, 2, 3, 4, 5] as const;

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const str = (v: unknown) => (typeof v === "string" ? v : "");
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A yyyy-mm-dd date that exists, or null when blank. undefined when it doesn't look right. */
export function parseDay(raw: string): string | null | undefined {
  const value = raw.trim();
  if (!value) return null;
  if (!DATE.test(value)) return undefined;
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) return undefined;
  return value;
}

function level(raw: unknown): number | null {
  const n = Number(str(raw).trim());
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

export type PlanField = "title" | "reviewOn";
export type PlanInput = { title: string; reviewOn: string | null };

export function validatePlan(raw: { title?: unknown; reviewOn?: unknown }) {
  const errors: FieldErrors<PlanField> = {};
  const title = squash(str(raw.title));
  const reviewOn = parseDay(str(raw.reviewOn));
  if (!title) errors.title = "Give the plan a title.";
  else if (title.length > PLAN_LIMITS.title) errors.title = `Keep the title to ${PLAN_LIMITS.title} characters.`;
  if (reviewOn === undefined) errors.reviewOn = "Enter the review date as a date, or leave it blank.";
  if (Object.keys(errors).length) return { ok: false as const, errors };
  return { ok: true as const, plan: { title, reviewOn: reviewOn ?? null } satisfies PlanInput };
}

export type GoalField = "competency" | "currentLevel" | "targetLevel" | "why";
export type GoalInput = { competency: string; currentLevel: number; targetLevel: number; why: string };

/**
 * A goal. The competency comes from the list (`competency`) or, when the list
 * says "own", from the typed name (`customCompetency`).
 */
export function validateGoal(raw: { competency?: unknown; customCompetency?: unknown; currentLevel?: unknown; targetLevel?: unknown; why?: unknown }) {
  const errors: FieldErrors<GoalField> = {};
  const picked = squash(str(raw.competency));
  const competency = picked === "own" || picked === "" ? squash(str(raw.customCompetency)) : picked;
  const currentLevel = level(raw.currentLevel);
  const targetLevel = level(raw.targetLevel);
  const why = str(raw.why).trim();
  if (!competency) errors.competency = "Choose a competency, or type your own.";
  else if (competency.length > PLAN_LIMITS.competency) errors.competency = `Keep the competency to ${PLAN_LIMITS.competency} characters.`;
  if (currentLevel === null) errors.currentLevel = "Choose where they are now, from 1 to 5.";
  if (targetLevel === null) errors.targetLevel = "Choose the level to aim for, from 1 to 5.";
  if (why.length > PLAN_LIMITS.why) errors.why = `Keep this to ${PLAN_LIMITS.why} characters.`;
  if (Object.keys(errors).length) return { ok: false as const, errors };
  return { ok: true as const, goal: { competency, currentLevel: currentLevel!, targetLevel: targetLevel!, why } satisfies GoalInput };
}

export type ActionField = "text" | "kind" | "dueOn" | "status";
export type ActionInput = { text: string; kind: ActionKind; dueOn: string | null; status: ActionStatus };

export function validateAction(raw: { text?: unknown; kind?: unknown; dueOn?: unknown; status?: unknown }) {
  const errors: FieldErrors<ActionField> = {};
  const text = squash(str(raw.text));
  const kind = str(raw.kind) as ActionKind;
  const status = (str(raw.status) || "not_started") as ActionStatus;
  const dueOn = parseDay(str(raw.dueOn));
  if (!text) errors.text = "Say what the action is.";
  else if (text.length > PLAN_LIMITS.action) errors.text = `Keep the action to ${PLAN_LIMITS.action} characters.`;
  if (!ACTION_KINDS.includes(kind)) errors.kind = "Choose what kind of action this is.";
  if (!ACTION_STATUSES.includes(status)) errors.status = "Choose a status.";
  if (dueOn === undefined) errors.dueOn = "Enter the due date as a date, or leave it blank.";
  if (Object.keys(errors).length) return { ok: false as const, errors };
  return { ok: true as const, action: { text, kind, dueOn: dueOn ?? null, status } satisfies ActionInput };
}

export const CHECK_IN_NOTE_MAX = 2000;
export type CheckInField = "heldOn" | "note" | "levels";
export type CheckInInput = { heldOn: string; note: string; levels: Record<string, number> };

/**
 * A check-in: the date it was held (today or earlier), a short note, and a
 * level from 1 to 5 for every goal in `goalIds` (form fields `level-<goalId>`).
 */
export function validateCheckIn(raw: { heldOn?: unknown; note?: unknown; levels?: Record<string, unknown> }, goalIds: string[], today: string) {
  const errors: FieldErrors<CheckInField> = {};
  const heldOn = parseDay(str(raw.heldOn));
  const note = str(raw.note).trim();
  if (!heldOn) errors.heldOn = "Enter the date of the check-in.";
  else if (heldOn > today) errors.heldOn = "Record a check-in once it has happened, so the date can't be later than today.";
  if (note.length > CHECK_IN_NOTE_MAX) errors.note = `Keep the note to ${CHECK_IN_NOTE_MAX} characters.`;
  const levels: Record<string, number> = {};
  for (const id of goalIds) {
    const n = level(raw.levels?.[id]);
    if (n === null) errors.levels = "Choose a level from 1 to 5 for every goal.";
    else levels[id] = n;
  }
  if (!note && goalIds.length === 0 && !errors.note) errors.note = "Write a short note about the check-in.";
  if (Object.keys(errors).length) return { ok: false as const, errors };
  return { ok: true as const, checkIn: { heldOn: heldOn!, note, levels } satisfies CheckInInput };
}
