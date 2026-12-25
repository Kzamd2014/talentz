"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { MAX_CHANGE_ITEMS } from "@/lib/changes/plan";
import { isCheckKind, questionsIn, readAnswers } from "@/lib/checks/questions";
import { saveCheck } from "@/lib/data/change-checks";
import { addGapsToPlan } from "@/lib/data/change-plan";
import { isUuid } from "@/lib/ids";

export type CheckFormState = {
  error?: string;
  /** Keys of questions with no answer, in order. */
  missing?: string[];
  /** What was chosen, so a refused form keeps it. */
  values?: Record<string, string>;
  /** Bumped on each refusal, so the form goes back to the first question to answer. */
  tries?: number;
};

const NOT_FOUND = "This change no longer exists.";
const pagePath = (changeId: string) => `/dashboard/changes/${changeId}/checks`;

export async function saveCheckAction(changeId: string, kind: string, prev: CheckFormState, form: FormData): Promise<CheckFormState> {
  const practitioner = await requirePractitioner();
  const tries = (prev.tries ?? 0) + 1;
  if (!isUuid(String(changeId)) || !isCheckKind(kind)) return { error: NOT_FOUND, tries };
  const values = Object.fromEntries(questionsIn(kind).map((q) => [q.key, String(form.get(q.key) ?? "")]));
  const read = readAnswers(kind, values);
  if (!read.ok) return { missing: read.missing, values, tries };
  if (!(await saveCheck(getDb(), practitioner.orgId, changeId, kind, read.answers))) return { error: NOT_FOUND, values, tries };
  revalidatePath(pagePath(changeId));
  revalidatePath(`/dashboard/changes/${changeId}/plan`);
  redirect(`${pagePath(changeId)}?done=${kind}`);
}

export type AddGapsState = { message?: string; error?: string };

/** Put the chosen gaps' actions in the change plan. */
export async function addGapsAction(changeId: string, _prev: AddGapsState, form: FormData): Promise<AddGapsState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId))) return { error: NOT_FOUND };
  const chosen = form.getAll("gap").filter((g): g is string => typeof g === "string");
  if (!chosen.length) return { error: "Choose at least one action to add." };
  const { result, added, drafted } = await addGapsToPlan(getDb(), practitioner.orgId, changeId, chosen);
  if (result === "missing") return { error: NOT_FOUND };
  if (result === "full") return { error: `A plan can hold up to ${MAX_CHANGE_ITEMS} actions. Choose fewer, or remove some from the plan first.` };
  revalidatePath(pagePath(changeId));
  revalidatePath(`/dashboard/changes/${changeId}/plan`);
  revalidatePath("/dashboard/actions");
  if (!added) return { message: "Those actions are already in the change plan." };
  const words = `${added} ${added === 1 ? "action was" : "actions were"} added to the change plan.`;
  return { message: drafted ? `${words} You had no saved plan yet, so Talentz saved its draft with ${added === 1 ? "this" : "these"} in it. Open the plan to edit it.` : words };
}
