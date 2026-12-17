"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { planForNextStep } from "@/lib/data/talent-grid";
import { isUuid } from "@/lib/ids";

/**
 * Start from a box's suggested next step: go to the person's open plan (or a
 * new one), with the box's suggested step shown beside the "Add a goal" form.
 */
export async function nextStepAction(reviewId: string, personId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(reviewId) || !isUuid(personId)) return { error: "This person or review wasn't found." };
  const result = await planForNextStep(getDb(), practitioner.orgId, reviewId, personId);
  if (!result.ok) return { error: result.reason === "not-placed" ? "Place them first." : "This person or review wasn't found." };
  redirect(`/dashboard/plans/${result.planId}?review=${reviewId}#add-goal-heading`);
}
