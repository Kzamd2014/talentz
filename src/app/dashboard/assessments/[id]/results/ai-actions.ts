"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { clearAiThemes, generateAiThemes } from "@/lib/data/ai";
import { isUuid } from "@/lib/ids";

export type AiThemesState = { ok?: boolean; error?: string };

export async function writeAiThemesAction(assessmentId: string): Promise<AiThemesState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(assessmentId)) return { error: "This assessment wasn't found." };
  const result = await generateAiThemes(getDb(), practitioner.orgId, assessmentId);
  if (!result.ok) return { error: result.error };
  revalidatePath(`/dashboard/assessments/${assessmentId}/results`);
  return { ok: true };
}

export async function clearAiThemesAction(assessmentId: string): Promise<AiThemesState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(assessmentId)) return { error: "This assessment wasn't found." };
  if (!(await clearAiThemes(getDb(), practitioner.orgId, assessmentId))) return { error: "This assessment wasn't found." };
  revalidatePath(`/dashboard/assessments/${assessmentId}/results`);
  return { ok: true };
}
