"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { resetPlan, savePlan } from "@/lib/data/plan";
import { isUuid } from "@/lib/ids";

const paths = (id: string) => {
  revalidatePath(`/dashboard/assessments/${id}/plan`);
  revalidatePath(`/dashboard/assessments/${id}/results`);
};

export type PlanSaveState = { ok?: boolean; error?: string };

export async function savePlanAction(assessmentId: string, plan: unknown): Promise<PlanSaveState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(assessmentId)) return { error: "This assessment wasn't found." };
  const result = await savePlan(getDb(), practitioner.orgId, assessmentId, plan);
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
