"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { isUuid } from "@/lib/ids";
import { LIMITS, validateDraft } from "@/lib/builder/draft";
import { recordActivity } from "@/lib/data/activity";
import { deleteDraftAssessment } from "@/lib/data/assessments";
import { addSampleSurvey, removeSampleSurvey } from "@/lib/data/sample-survey";
import { createAssessment, saveDraft } from "@/lib/data/builder";
import { attachAssessment } from "@/lib/data/changes";
import { cleanRoundLabel } from "@/lib/changes/validate";

export type CreateState = { error?: string };

/** Start a new draft assessment from a template, or blank. */
export async function createAssessmentAction(
  _previous: CreateState,
  formData: FormData,
): Promise<CreateState> {
  const practitioner = await requirePractitioner();
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  const source = String(formData.get("source") ?? "");

  if (!name) return { error: "Give the assessment a name." };
  if (name.length > LIMITS.name) return { error: `Keep the name under ${LIMITS.name} characters.` };
  if (!source) return { error: "Choose a template, or start blank." };

  if (source !== "blank" && !isUuid(source)) return { error: "That template isn't available. Choose another." };
  // Optional: the change this assessment is for, and its place in it.
  const changeId = String(formData.get("change") ?? "");
  const roundLabel = cleanRoundLabel(formData.get("roundLabel"));
  if (changeId && !isUuid(changeId)) return { error: "That change no longer exists." };
  if (roundLabel === false) return { error: "Keep the label short (60 characters at most)." };
  const templateId = source === "blank" ? null : source;
  const id = await createAssessment(getDb(), practitioner.orgId, templateId, name);
  if (!id) return { error: "That template isn't available. Choose another." };
  // If the change was deleted meanwhile, the draft is still made, on its own.
  if (changeId) await attachAssessment(getDb(), practitioner.orgId, changeId, id, roundLabel);
  await recordActivity(getDb(), practitioner, "assessment_created", { assessmentId: id });
  redirect(`/dashboard/assessments/${id}/questions`);
}

export type SaveState = { ok?: boolean; errors?: string[]; savedAt?: string };

/** Save the builder's draft. The draft arrives as JSON and is fully re-checked here. */
export async function saveDraftAction(id: string, json: string): Promise<SaveState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(id))) return { errors: ["This assessment no longer exists."] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { errors: ["Something went wrong. Reload the page and try again."] };
  }
  const result = validateDraft(parsed);
  if (!result.ok) return { errors: result.errors };

  const saved = await saveDraft(getDb(), practitioner.orgId, id, result.draft);
  if (saved === "not-found") return { errors: ["This assessment no longer exists."] };
  if (saved === "not-draft") return { errors: ["This assessment is no longer a draft, so its questions can't change."] };
  if (saved === "not-for-360") return { errors: ["Recommend and choice questions can't be used in a 360. Remove them and save again."] };
  return { ok: true, savedAt: new Date().toISOString() };
}

/** Delete a draft that never opened, and go back to the list it was on. */
export async function deleteDraftAction(id: string): Promise<{ error: string }> {
  const practitioner = await requirePractitioner();
  const deleted = isUuid(String(id)) ? await deleteDraftAssessment(getDb(), practitioner.orgId, id) : null;
  if (!deleted) return { error: "This is no longer a draft, so it can't be deleted. Reload the page to see where it is." };
  await recordActivity(getDb(), practitioner, "assessment_deleted", { text: deleted.name });
  redirect(deleted.kind === "feedback_360" ? "/dashboard/feedback" : "/dashboard/assessments");
}

/** Add the sample survey to a new organization and open its report. */
export async function addSampleAction(): Promise<{ error: string }> {
  const practitioner = await requirePractitioner();
  const id = await addSampleSurvey(getDb(), practitioner.orgId);
  if (!id) return { error: "Your organization already has surveys, so the sample wasn't added." };
  redirect(`/dashboard/assessments/${id}/results`);
}

/** Take the sample survey and its made-up answers away again. */
export async function removeSampleAction(): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!(await removeSampleSurvey(getDb(), practitioner.orgId))) return { error: "The sample couldn't be removed. Reload the page to see if it is still there." };
  revalidatePath("/dashboard", "layout");
  return {};
}
