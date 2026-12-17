"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { start360 } from "@/lib/data/feedback";
import { isUuid } from "@/lib/ids";

export type Start360State = { error?: string; fieldErrors?: { person?: string; template?: string } };

/** Start a 360 for someone on the people list, then go to choosing raters. */
export async function start360Action(_prev: Start360State, form: FormData): Promise<Start360State> {
  const practitioner = await requirePractitioner();
  const personId = String(form.get("person") ?? "");
  const templateId = String(form.get("template") ?? "");
  const fieldErrors: Start360State["fieldErrors"] = {};
  if (!isUuid(personId)) fieldErrors.person = "Choose who the 360 is for.";
  if (!isUuid(templateId)) fieldErrors.template = "Choose a competency set.";
  if (fieldErrors.person || fieldErrors.template) return { fieldErrors };
  const result = await start360(getDb(), practitioner.orgId, { personId, templateId });
  if (!result.ok) {
    return result.reason === "no-person"
      ? { fieldErrors: { person: "That person is no longer on the list. Choose another." } }
      : { fieldErrors: { template: "That competency set isn't available. Choose another." } };
  }
  await recordActivity(getDb(), practitioner, "assessment_created", { assessmentId: result.id });
  redirect(`/dashboard/assessments/${result.id}/people`);
}
