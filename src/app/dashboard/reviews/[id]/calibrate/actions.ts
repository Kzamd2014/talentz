"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { moveInCalibration, readGuide, REASON_MAX, saveSpreadGuide, setSharedView } from "@/lib/data/calibration";
import { readLevel, reviewName } from "@/lib/data/talent-reviews";
import { isUuid } from "@/lib/ids";

export type MoveState = { error?: string; message?: string; fieldErrors?: { reason?: string; level?: string } };

/** Move someone during calibration. A reason is required; the move is logged. */
export async function moveAction(reviewId: string, personId: string, _prev: MoveState, form: FormData): Promise<MoveState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(reviewId) || !isUuid(personId)) return { error: "This person or review wasn't found." };
  const performance = readLevel(form.get("performance"));
  const potential = readLevel(form.get("potential"));
  const reason = String(form.get("reason") ?? "").trim();
  if (!performance || !potential) return { fieldErrors: { level: "Choose both performance and potential." } };
  if (!reason) return { fieldErrors: { reason: "Give a one-line reason for the move." } };
  if (reason.length > REASON_MAX) return { fieldErrors: { reason: `Keep the reason to ${REASON_MAX} characters.` } };
  const result = await moveInCalibration(getDb(), practitioner.orgId, practitioner, reviewId, personId, { performance, potential, reason });
  if (result === "unchanged") return { error: "That's where they are already." };
  if (result === "closed") return { error: "This review is closed, so it can't change." };
  if (result === "reason") return { fieldErrors: { reason: "Give a one-line reason for the move." } };
  if (result !== "ok") return { error: "This person or review wasn't found." };
  const name = await reviewName(getDb(), practitioner.orgId, reviewId);
  if (name) await recordActivity(getDb(), practitioner, "talent_placement_changed", { text: name });
  revalidatePath(`/dashboard/reviews/${reviewId}/calibrate`);
  return { message: "Moved and logged." };
}

/** Let managers in the meeting see everyone in the review, or only their own teams. */
export async function setSharedViewAction(reviewId: string, on: boolean): Promise<{ error?: string } | undefined> {
  const practitioner = await requirePractitioner();
  if (!isUuid(reviewId)) return { error: "This review wasn't found." };
  const result = await setSharedView(getDb(), practitioner.orgId, reviewId, on === true);
  if (result === "closed") return { error: "This review is closed." };
  if (result !== "ok") return { error: "This review wasn't found." };
  revalidatePath(`/dashboard/reviews/${reviewId}/calibrate`);
}

export type GuideState = { error?: string; message?: string };

/** Save the organization's spread guide (percentages for low, medium and high), or clear it. */
export async function saveSpreadGuideAction(reviewId: string, _prev: GuideState, form: FormData): Promise<GuideState> {
  const practitioner = await requirePractitioner();
  if (form.get("clear") === "1") {
    await saveSpreadGuide(getDb(), practitioner.orgId, null);
    if (isUuid(reviewId)) revalidatePath(`/dashboard/reviews/${reviewId}/calibrate`);
    return { message: "Guide cleared." };
  }
  const guide = readGuide({ low: form.get("low"), medium: form.get("medium"), high: form.get("high") });
  if (!guide) return { error: "Enter three whole percentages that add up to 100." };
  await saveSpreadGuide(getDb(), practitioner.orgId, guide);
  if (isUuid(reviewId)) revalidatePath(`/dashboard/reviews/${reviewId}/calibrate`);
  return { message: "Guide saved. It's a guide only: nothing is forced." };
}
