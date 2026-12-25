"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { ACTION_SOURCES, type ActionSource, setActionStatus } from "@/lib/data/plan-actions";
import { removeTeamActionAsPractitioner } from "@/lib/data/team-actions";
import { isUuid } from "@/lib/ids";
import { isActionStatus } from "@/lib/plan/progress";

export type StatusState = { ok?: boolean; error?: string };

const GONE = "This action is no longer in its plan. Reload the page to see the latest.";

/** The page isn't refreshed: the action stays where it is in the list until the next visit, so nothing jumps while someone works down it. */
export async function setActionStatusAction(kind: string, sourceId: string, actionId: string, status: string): Promise<StatusState> {
  const practitioner = await requirePractitioner();
  const known = ACTION_SOURCES.find((k): k is ActionSource => k === kind);
  if (!known || !isUuid(String(sourceId)) || typeof actionId !== "string" || !isActionStatus(status)) return { error: GONE };
  if (known === "team-action" && !isUuid(actionId)) return { error: GONE };
  return (await setActionStatus(getDb(), practitioner.orgId, known, sourceId, actionId, status)) ? { ok: true } : { error: GONE };
}

/** Remove an action a manager agreed with their team, for example because it names someone. */
export async function removeAgreedActionAction(id: string): Promise<StatusState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(id)) || !(await removeTeamActionAsPractitioner(getDb(), practitioner.orgId, id))) return { error: "This action is no longer here. Reload the page to see the latest." };
  revalidatePath("/dashboard", "layout");
  return {};
}
