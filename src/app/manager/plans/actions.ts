"use server";

/**
 * A manager's actions on a plan shared with them. Each starts with
 * requireManager() and passes the manager's own organization and user id;
 * access (shared, open, person on one of their teams) is checked again in
 * the same transaction as the write.
 */
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { NOTE_MAX } from "@/lib/data/dev-plans";
import { addManagerNote, type ManagerChange, setManagerLevel } from "@/lib/data/manager-plans";
import { isUuid } from "@/lib/ids";

export type ManagerPlanState = { error?: string; message?: string };
export type ManagerNoteState = ManagerPlanState & { fieldErrors?: { text?: string }; text?: string };

const GONE = "This plan is no longer shared with you, or it has changed. Reload the page.";

function outcome(result: ManagerChange, planId: string, message: string): ManagerPlanState {
  if (result === "not-found") return { error: GONE };
  revalidatePath(`/manager/plans/${planId}`);
  return { message };
}

export async function setManagerLevelAction(planId: string, goalId: string, _prev: ManagerPlanState, form: FormData): Promise<ManagerPlanState> {
  const manager = await requireManager();
  if (!isUuid(String(planId)) || !isUuid(String(goalId))) return { error: GONE };
  const raw = String(form.get("managerLevel") ?? "");
  const level = raw === "" ? null : Number(raw);
  if (level !== null && !(Number.isInteger(level) && level >= 1 && level <= 5)) return { error: "Choose a level from 1 to 5." };
  const result = await setManagerLevel(getDb(), manager.orgId, manager.userId, planId, goalId, level);
  return outcome(result, planId, level === null ? "Your view was cleared." : `Your view, ${level}, was saved.`);
}

export async function addManagerNoteAction(planId: string, _prev: ManagerNoteState, form: FormData): Promise<ManagerNoteState> {
  const manager = await requireManager();
  if (!isUuid(String(planId))) return { error: GONE };
  const text = String(form.get("text") ?? "").trim();
  if (!text) return { fieldErrors: { text: "Write a note first." }, text };
  if (text.length > NOTE_MAX) return { fieldErrors: { text: `Keep the note to ${NOTE_MAX} characters.` }, text };
  const result = await addManagerNote(getDb(), manager.orgId, manager.userId, planId, text);
  return outcome(result, planId, "Your note was added.");
}
