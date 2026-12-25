"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { saveTeamAction, type TeamActionErrors, validateTeamAction } from "@/lib/data/team-actions";
import { isUuid } from "@/lib/ids";

export type AgreeState = { error?: string; fieldErrors?: TeamActionErrors; message?: string };

const GONE = "You can't change this team's action any more. Reload the page to see the latest.";

/** Save or change the action a manager agreed with one of their teams. */
export async function saveTeamActionAction(surveyId: string, teamId: string, _prev: AgreeState, form: FormData): Promise<AgreeState> {
  const manager = await requireManager();
  if (!isUuid(String(surveyId)) || !isUuid(String(teamId))) return { error: GONE };
  const checked = validateTeamAction({ title: form.get("title"), dueOn: form.get("dueOn") });
  if (!checked.ok) return { fieldErrors: checked.fieldErrors };
  if (!(await saveTeamAction(getDb(), manager.orgId, manager.userId, surveyId, teamId, { title: checked.title, dueOn: checked.dueOn }))) return { error: GONE };
  revalidatePath("/manager", "layout");
  return { message: "Saved. You can follow it under “Your open actions” on the Your teams page." };
}
