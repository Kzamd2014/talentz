"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import {
  acceptProposal,
  addJoiners,
  closeReview,
  createReview,
  readLevel,
  REVIEW_NAME_MAX,
  reviewName,
  type ReviewChange,
  savePlacement,
} from "@/lib/data/talent-reviews";
import { isUuid } from "@/lib/ids";

export type CreateReviewState = { error?: string; fieldErrors?: { name?: string; reviewOn?: string; teams?: string; from?: string } };

/** Open a talent review, then go to placing people. */
export async function createReviewAction(_prev: CreateReviewState, form: FormData): Promise<CreateReviewState> {
  const practitioner = await requirePractitioner();
  const name = String(form.get("name") ?? "").trim();
  const reviewOn = String(form.get("reviewOn") ?? "");
  const teamIds = form.getAll("teams").map(String);
  const from = String(form.get("from") ?? "");
  const fieldErrors: CreateReviewState["fieldErrors"] = {};
  if (!name) fieldErrors.name = "Give the review a name, for example \"Mid-year review 2027\".";
  else if (name.length > REVIEW_NAME_MAX) fieldErrors.name = `Use ${REVIEW_NAME_MAX} characters or fewer.`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reviewOn)) fieldErrors.reviewOn = "Enter the date of the review.";
  if (!teamIds.length || !teamIds.every(isUuid)) fieldErrors.teams = "Choose at least one team.";
  if (from && !isUuid(from)) fieldErrors.from = "Choose a closed review, or start fresh.";
  if (Object.keys(fieldErrors).length) return { fieldErrors };
  const result = await createReview(getDb(), practitioner.orgId, { name, reviewOn, teamIds, fromReviewId: from || null });
  if (!result.ok) {
    const messages = {
      name: { name: "Give the review a name." },
      date: { reviewOn: "Enter a real date." },
      teams: { teams: "A team you chose no longer exists. Choose again." },
      from: { from: "That review isn't closed or no longer exists. Choose another." },
    } as const;
    return { fieldErrors: messages[result.reason] };
  }
  await recordActivity(getDb(), practitioner, "talent_review_opened", { text: name });
  redirect(`/dashboard/reviews/${result.id}`);
}

/** The activity record names the review, never the person. */
async function recordReview(actor: Parameters<typeof recordActivity>[1], action: Parameters<typeof recordActivity>[2], reviewId: string) {
  const name = await reviewName(getDb(), actor.orgId, reviewId);
  if (name) await recordActivity(getDb(), actor, action, { text: name });
}

const REFUSED: Record<Exclude<ReviewChange, "ok">, string> = {
  "not-found": "This person or review wasn't found.",
  closed: "This review is closed, so it can't change.",
};

export type PlacementState = { error?: string; message?: string };

/** Set the agreed placement for one person. */
export async function savePlacementAction(reviewId: string, personId: string, _prev: PlacementState, form: FormData): Promise<PlacementState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(reviewId) || !isUuid(personId)) return { error: REFUSED["not-found"] };
  const result = await savePlacement(getDb(), practitioner.orgId, reviewId, personId, {
    performance: readLevel(form.get("performance")),
    potential: readLevel(form.get("potential")),
    note: String(form.get("note") ?? ""),
  });
  if (result !== "ok") return { error: REFUSED[result] };
  await recordReview(practitioner, "talent_placement_changed", reviewId);
  revalidatePath(`/dashboard/reviews/${reviewId}`);
  return { message: "Saved." };
}

/** Take the manager's proposal as the agreed placement. */
export async function acceptProposalAction(reviewId: string, personId: string): Promise<{ error?: string } | undefined> {
  const practitioner = await requirePractitioner();
  if (!isUuid(reviewId) || !isUuid(personId)) return { error: REFUSED["not-found"] };
  const result = await acceptProposal(getDb(), practitioner.orgId, reviewId, personId);
  if (result !== "ok") return { error: REFUSED[result] };
  await recordReview(practitioner, "talent_placement_changed", reviewId);
  revalidatePath(`/dashboard/reviews/${reviewId}`);
}

/** Bring in people who joined the review's teams since it opened. */
export async function addJoinersAction(reviewId: string): Promise<{ error?: string; message?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(reviewId)) return { error: REFUSED["not-found"] };
  const result = await addJoiners(getDb(), practitioner.orgId, reviewId);
  if (result.state !== "ok") return { error: REFUSED[result.state] };
  revalidatePath(`/dashboard/reviews/${reviewId}`);
  return { message: result.added === 0 ? "Everyone on these teams is already in the review." : `Added ${result.added === 1 ? "1 person" : `${result.added} people`}.` };
}

/** Close the review: it becomes a locked record. */
export async function closeReviewAction(reviewId: string): Promise<{ error?: string } | undefined> {
  const practitioner = await requirePractitioner();
  if (!isUuid(reviewId)) return { error: REFUSED["not-found"] };
  const result = await closeReview(getDb(), practitioner.orgId, reviewId);
  if (result !== "ok") return { error: REFUSED[result] };
  await recordReview(practitioner, "talent_review_closed", reviewId);
  revalidatePath(`/dashboard/reviews/${reviewId}`);
}
