"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { removeTeamAction, setTeamActionStatus } from "@/lib/data/team-actions";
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

/** A manager sets the status of the action they agreed with one of their teams. */
export async function setTeamActionStatusAction(id: string, status: string): Promise<{ ok?: boolean; error?: string }> {
  const manager = await requireManager();
  if (!isUuid(String(id)) || !isActionStatus(status)) return { error: GONE };
  return (await setTeamActionStatus(getDb(), manager.orgId, manager.userId, id, status)) ? { ok: true } : { error: GONE };
}

/** A manager removes the action agreed with one of their teams. */
export async function removeTeamActionAction(id: string): Promise<{ error?: string }> {
  const manager = await requireManager();
  if (!isUuid(String(id)) || !(await removeTeamAction(getDb(), manager.orgId, manager.userId, id))) return { error: GONE };
  revalidatePath("/manager", "layout");
  return {};
}
