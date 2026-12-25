/**
 * Following plan actions to done, for survey action plans and change plans.
 * Each action has a short id, unique in its plan, that its status is stored
 * under. Pure functions, shared by the server, the editors and tests.
 */
import { addDays, isOverdue } from "@/lib/dev-plans/check-ins";
import { ACTION_STATUSES, type ActionStatus } from "@/lib/dev-plans/validate";
import { plainDay } from "@/lib/tasks/file";

export type ActionProgress = { status: ActionStatus; doneOn: string | null };
/** By action id. An action that isn't in it hasn't been started. */
export type PlanProgress = Record<string, ActionProgress>;

export const isActionStatus = (value: unknown): value is ActionStatus => (ACTION_STATUSES as readonly unknown[]).includes(value);

/** An id from the browser, or null when it isn't one or another action in the plan has it. */
export function actionId(value: unknown, seen: Set<string>): string | null {
  if (typeof value !== "string" || !/^[a-z0-9-]{1,40}$/.test(value) || seen.has(value)) return null;
  seen.add(value);
  return value;
}

/** Plans saved before actions had ids get one from their place; saving the plan then keeps it. */
export function withIds<T extends { id?: string }>(items: T[]): (T & { id: string })[] {
  return items.map((item, n) => ({ ...item, id: item.id ?? `a${n}` }));
}

/** The statuses someone changed while editing a plan. Actions sent without one keep the status they have. */
export function statusChanges(input: unknown): Map<string, ActionStatus> {
  const items = (input as { items?: unknown } | null)?.items;
  const changes = new Map<string, ActionStatus>();
  for (const raw of Array.isArray(items) ? items : []) {
    const { id, status } = (raw ?? {}) as { id?: unknown; status?: unknown };
    if (typeof id === "string" && isActionStatus(status) && !changes.has(id)) changes.set(id, status);
  }
  return changes;
}

export const mediumDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });

/** A due date as people read it. Plans saved before due dates were dates may hold a phrase, such as "end of March". */
export function dueWords(due: string): string {
  const day = plainDay(due);
  return day ? mediumDay(day) : due;
}

export const DUE_SOON_DAYS = 14;
export type DueGroup = "overdue" | "soon" | "later" | "no-date" | "done";

/** Where an action belongs in a list of work. */
export function dueGroup(action: { dueOn: string | null; status: ActionStatus }, today: string): DueGroup {
  if (action.status === "done") return "done";
  if (!action.dueOn) return "no-date";
  if (isOverdue(action, today)) return "overdue";
  return action.dueOn <= addDays(today, DUE_SOON_DAYS) ? "soon" : "later";
}

/** "In progress" or "Done Mar 3, 2027" for a report; empty until someone starts the action. */
export function progressWords(progress: ActionProgress | undefined): string {
  if (progress?.status === "done") return progress.doneOn ? `Done ${mediumDay(progress.doneOn)}` : "Done";
  return progress?.status === "in_progress" ? "In progress" : "";
}

/**
 * "2 of 5 actions done", or empty while nothing has been started. Actions with
 * no id aren't counted: a report keeps the status of actions about people on
 * the stakeholder map to itself.
 */
export function progressSummary(all: { id?: string }[], progress: PlanProgress, noun: { one: string; many: string } = { one: "action", many: "actions" }): string {
  const items = all.filter((i) => i.id);
  const mine = items.map((i) => progress[i.id ?? ""]).filter((p) => p && p.status !== "not_started");
  return mine.length ? `${mine.filter((p) => p.status === "done").length} of ${items.length} ${items.length === 1 ? noun.one : noun.many} done${items.length < all.length ? ", not counting actions about people on the stakeholder map" : ""}` : "";
}
