"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import type { ChangePlanItem } from "@/lib/changes/plan";
import { draftAiChangePlan, resetChangePlan, saveChangePlan } from "@/lib/data/change-plan";
import { isUuid } from "@/lib/ids";

const NOT_FOUND = "This change no longer exists.";
const refresh = (changeId: string) => revalidatePath(`/dashboard/changes/${changeId}/plan`);

export type ChangePlanSaveState = { ok?: boolean; error?: string };

export async function saveChangePlanAction(changeId: string, plan: unknown, fromAi = false): Promise<ChangePlanSaveState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId))) return { error: NOT_FOUND };
  const result = await saveChangePlan(getDb(), practitioner.orgId, changeId, plan, fromAi === true ? "ai" : "template");
  if (!result.ok) return { error: result.error };
  refresh(changeId);
  return { ok: true };
}

export async function resetChangePlanAction(changeId: string): Promise<ChangePlanSaveState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId))) return { error: NOT_FOUND };
  if (!(await resetChangePlan(getDb(), practitioner.orgId, changeId))) return { error: NOT_FOUND };
  refresh(changeId);
  return { ok: true };
}

export type AiChangePlanState = { items?: ChangePlanItem[]; error?: string };

/** An AI draft for the editor. If the AI fails, the template draft comes back with the error. Nothing is saved. */
export async function draftAiChangePlanAction(changeId: string): Promise<AiChangePlanState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId))) return { error: NOT_FOUND };
  const result = await draftAiChangePlan(getDb(), practitioner.orgId, changeId);
  return result.ok ? { items: result.plan.items } : { error: result.error, items: result.plan?.items };
}
