"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { createTraining, deleteTraining, setUpSurvey, updateTraining } from "@/lib/data/training";
import { isUuid } from "@/lib/ids";
import { isStage, type TrainingFieldErrors, validateTraining } from "@/lib/training/stages";

export type TrainingState = { error?: string; fieldErrors?: TrainingFieldErrors };

const PATH = "/dashboard/training";
const NOT_FOUND = "This program no longer exists.";
const refresh = () => {
  revalidatePath("/dashboard");
  revalidatePath(PATH, "layout");
};

const read = (form: FormData) =>
  validateTraining({
    name: form.get("name"),
    goal: form.get("goal"),
    startsOn: form.get("startsOn"),
    endsOn: form.get("endsOn"),
    followUpDays: form.get("followUpDays"),
  });

export async function createTrainingAction(_prev: TrainingState, form: FormData): Promise<TrainingState> {
  const practitioner = await requirePractitioner();
  const input = read(form);
  if (!input.ok) return { fieldErrors: input.fieldErrors };
  const id = await createTraining(getDb(), practitioner.orgId, input.training);
  refresh();
  redirect(`${PATH}/${id}`);
}

export async function updateTrainingAction(id: string, _prev: TrainingState, form: FormData): Promise<TrainingState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(id))) return { error: NOT_FOUND };
  const input = read(form);
  if (!input.ok) return { fieldErrors: input.fieldErrors };
  if (!(await updateTraining(getDb(), practitioner.orgId, id, input.training))) return { error: NOT_FOUND };
  refresh();
  redirect(`${PATH}/${id}`);
}

/** Delete a program. Its surveys stay. */
export async function deleteTrainingAction(id: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(id)) || !(await deleteTraining(getDb(), practitioner.orgId, id))) return { error: NOT_FOUND };
  refresh();
  redirect(PATH);
}

/** Make the draft survey for a stage, then open its questions to check. */
export async function setUpSurveyAction(id: string, stage: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(id)) || !isStage(stage)) return { error: NOT_FOUND };
  const db = getDb();
  const result = await setUpSurvey(db, practitioner.orgId, id, stage);
  if (!result.ok) return { error: result.reason };
  await recordActivity(db, practitioner, "assessment_created", { assessmentId: result.assessmentId });
  refresh();
  redirect(`/dashboard/assessments/${result.assessmentId}/questions`);
}
