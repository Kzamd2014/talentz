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
      error:
        result.reason === "scheduled"
          ? "The next round is already set to open by itself. Reload the page to see it."
          : result.reason === "draft" ? "Open this assessment before running it again." : "This assessment wasn't found.",
    };
  }
  await recordActivity(getDb(), practitioner, "assessment_rerun", { assessmentId });
  revalidatePath("/dashboard");
  // A 360's raters come over too: open them to check before sending.
  redirect(`/dashboard/assessments/${result.id}/${result.kind === "feedback_360" ? "people" : "questions"}`);
}
