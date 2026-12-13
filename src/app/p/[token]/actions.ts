"use server";

/**
 * Actions on a person's own plan page. No sign-in: the private link's token
 * is the only permission, and it is checked again on every call.
 */
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { NOTE_MAX } from "@/lib/data/dev-plans";
import { acceptPlanNotice, addPersonNote, type PageChange, setActionDone, setSelfLevel, setSharing } from "@/lib/data/plan-page";
import { isUuid } from "@/lib/ids";

export type PageState = { error?: string; message?: string };

const STOPPED = "This link no longer works. Ask the person who sent it for a new one.";
const GONE = "This part of your plan has changed. Reload the page.";

function outcome(result: PageChange, token: string, message: string): PageState {
  if (result === "invalid") return { error: STOPPED };
  if (result === "not-found") return { error: GONE };
  revalidatePath(`/p/${token}`);
  return { message };
}

/** The person has read the notice and opens their plan. */
export async function acceptNoticeAction(token: string): Promise<PageState> {
  return outcome(await acceptPlanNotice(getDb(), String(token)), String(token), "");
}

export async function setSelfLevelAction(token: string, goalId: string, _prev: PageState, form: FormData): Promise<PageState> {
  if (!isUuid(String(goalId))) return { error: GONE };
  const raw = String(form.get("selfLevel") ?? "");
  const level = raw === "" ? null : Number(raw);
  if (level !== null && !(Number.isInteger(level) && level >= 1 && level <= 5)) return { error: "Choose a level from 1 to 5." };
  const result = await setSelfLevel(getDb(), String(token), goalId, level);
  return outcome(result, String(token), level === null ? "Your view was cleared." : `Your view, ${level}, was saved.`);
}

export async function setActionDoneAction(token: string, actionId: string, done: boolean): Promise<PageState> {
  if (!isUuid(String(actionId))) return { error: GONE };
  const result = await setActionDone(getDb(), String(token), actionId, done === true);
  return outcome(result, String(token), done ? "Marked done." : "Marked not done.");
}

export type NoteFormState = PageState & { fieldErrors?: { text?: string }; text?: string };

export async function addNoteAction(token: string, _prev: NoteFormState, form: FormData): Promise<NoteFormState> {
  const text = String(form.get("text") ?? "").trim();
  if (!text) return { fieldErrors: { text: "Write a note first." }, text };
  if (text.length > NOTE_MAX) return { fieldErrors: { text: `Keep the note to ${NOTE_MAX} characters.` }, text };
  const result = await addPersonNote(getDb(), String(token), text);
  return outcome(result, String(token), "Your note was added.");
}

export async function setSharingAction(token: string, on: boolean): Promise<PageState> {
  const result = await setSharing(getDb(), String(token), on === true);
  return outcome(
    result,
    String(token),
    on ? "Your plan is now shared with your manager." : "Your plan is no longer shared with your manager.",
  );
}
