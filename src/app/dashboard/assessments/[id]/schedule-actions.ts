"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { saveSchedule, stopSchedule } from "@/lib/data/schedule";
import { isUuid } from "@/lib/ids";
import { type ScheduleErrors, validateSchedule } from "@/lib/survey/schedule";

export type ScheduleState = { fieldErrors?: ScheduleErrors; error?: string; message?: string };

const REFUSED = {
  "not-found": "This assessment no longer exists.",
  "not-possible": "This survey can't be repeated on a schedule.",
  "newer-round": "This survey already has a newer round. Set up repeating on that one instead.",
  "still-open": "The round before it will still be open that day. Choose a day after it closes.",
} as const;

function refresh(...ids: string[]) {
  for (const id of new Set(ids)) revalidatePath(`/dashboard/assessments/${id}`);
  revalidatePath("/dashboard/assessments");
  revalidatePath("/dashboard");
}

/** Set or change how a survey repeats. */
export async function saveScheduleAction(assessmentId: string, _previous: ScheduleState, form: FormData): Promise<ScheduleState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: REFUSED["not-found"] };
  const checked = validateSchedule(Object.fromEntries(form));
  if (!checked.ok) return { fieldErrors: checked.errors };
  const saved = await saveSchedule(getDb(), practitioner.orgId, assessmentId, checked.schedule);
  if (!saved.ok) return { error: REFUSED[saved.reason] };
  refresh(assessmentId, saved.id);
  return { message: "Saved." };
}

/** Stop repeating: the next round stays as an ordinary draft. */
export async function stopScheduleAction(assessmentId: string): Promise<ScheduleState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: REFUSED["not-found"] };
  if (!(await stopSchedule(getDb(), practitioner.orgId, assessmentId))) return { error: "This round isn't set to open by itself any more. Reload the page." };
  refresh(assessmentId);
  return { message: "Stopped." };
}
