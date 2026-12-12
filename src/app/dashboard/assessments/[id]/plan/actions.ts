"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { draftAiPlan } from "@/lib/data/ai";
import { resetPlan, savePlan } from "@/lib/data/plan";
import { isUuid } from "@/lib/ids";
import type { PlanItem } from "@/lib/plan/draft";

const paths = (id: string) => {
  revalidatePath(`/dashboard/assessments/${id}/plan`);
  revalidatePath(`/dashboard/assessments/${id}/results`);
};

export type PlanSaveState = { ok?: boolean; error?: string };

export async function savePlanAction(assessmentId: string, plan: unknown, fromAi = false): Promise<PlanSaveState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(assessmentId)) return { error: "This assessment wasn't found." };
  const result = await savePlan(getDb(), practitioner.orgId, assessmentId, plan, fromAi === true ? "ai" : "template");
  if (!result.ok) return { error: result.error };
  paths(assessmentId);
  return { ok: true };
}

export async function resetPlanAction(assessmentId: string): Promise<PlanSaveState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(assessmentId)) return { error: "This assessment wasn't found." };
  const ok = await resetPlan(getDb(), practitioner.orgId, assessmentId);
  if (!ok) return { error: "This assessment wasn't found." };
  paths(assessmentId);
  return { ok: true };
}

export type AiDraftState = { items?: PlanItem[]; error?: string };

/** An AI draft for the editor. Nothing is saved until the practitioner saves. */
export async function draftAiPlanAction(assessmentId: string): Promise<AiDraftState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(assessmentId)) return { error: "This assessment wasn't found." };
  const result = await draftAiPlan(getDb(), practitioner.orgId, assessmentId);
  return result.ok ? { items: result.plan.items } : { error: result.error };
}
