"use server";

import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { type ActionSource, setActionStatus } from "@/lib/data/plan-actions";
import { isUuid } from "@/lib/ids";
import { isActionStatus } from "@/lib/plan/progress";
import { isTaskPlan } from "@/lib/tasks/file";

export type StatusState = { ok?: boolean; error?: string };

const GONE = "This action is no longer in its plan. Reload the page to see the latest.";

/** The page isn't refreshed: the action stays where it is in the list until the next visit, so nothing jumps while someone works down it. */
export async function setActionStatusAction(kind: string, sourceId: string, actionId: string, status: string): Promise<StatusState> {
  const practitioner = await requirePractitioner();
  if ((kind !== "comms" && !isTaskPlan(String(kind))) || !isUuid(String(sourceId)) || typeof actionId !== "string" || !isActionStatus(status)) return { error: GONE };
  return (await setActionStatus(getDb(), practitioner.orgId, kind as ActionSource, sourceId, actionId, status)) ? { ok: true } : { error: GONE };
}
