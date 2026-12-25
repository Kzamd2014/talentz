"use server";

import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { setManagerActionStatus } from "@/lib/data/team-changes";
import { isUuid } from "@/lib/ids";
import { isActionStatus } from "@/lib/plan/progress";

const GONE = "This action is no longer yours to update. Reload the page to see the latest.";

/** A manager sets the status of a change plan action that names them as the owner. The list isn't refreshed, so nothing jumps. */
export async function setManagerActionStatusAction(changeId: string, actionId: string, status: string): Promise<{ ok?: boolean; error?: string }> {
  const manager = await requireManager();
  if (!isUuid(String(changeId)) || typeof actionId !== "string" || !isActionStatus(status)) return { error: GONE };
  return (await setManagerActionStatus(getDb(), manager.orgId, manager.userId, changeId, actionId, status)) ? { ok: true } : { error: GONE };
}
