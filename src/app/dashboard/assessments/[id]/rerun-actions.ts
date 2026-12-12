"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { createRerun } from "@/lib/data/reruns";
import { isUuid } from "@/lib/ids";

/** Copy this assessment's questions and targets into a new draft round, then open its questions. */
export async function rerunAction(assessmentId: string): Promise<{ error: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(assessmentId)) return { error: "This assessment wasn't found." };
  const result = await createRerun(getDb(), practitioner.orgId, assessmentId);
  if (!result.ok) {
    return {
      error: result.reason === "draft" ? "Open this assessment before running it again." : "This assessment wasn't found.",
    };
  }
  await recordActivity(getDb(), practitioner, "assessment_rerun", { assessmentId });
  revalidatePath("/dashboard");
  redirect(`/dashboard/assessments/${result.id}/questions`);
}
