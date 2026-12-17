"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { proposePlacement, readLevel, reviewName } from "@/lib/data/talent-reviews";
import { isUuid } from "@/lib/ids";

export type ProposalState = { error?: string; message?: string };

/** A manager proposes a placement for one of their own people. Checked again inside the write. */
export async function proposePlacementAction(reviewId: string, personId: string, _prev: ProposalState, form: FormData): Promise<ProposalState> {
  const manager = await requireManager();
  if (!isUuid(reviewId) || !isUuid(personId)) return { error: "This person isn't in a review you can see." };
  const result = await proposePlacement(getDb(), manager.orgId, manager.userId, reviewId, personId, {
    performance: readLevel(form.get("performance")),
    potential: readLevel(form.get("potential")),
    note: String(form.get("note") ?? ""),
  });
  if (result === "closed") return { error: "This review is closed, so proposals can't change." };
  if (result === "off") return { error: "Your people team has turned off proposals from managers." };
  if (result !== "ok") return { error: "This person isn't in a review you can see." };
  const name = await reviewName(getDb(), manager.orgId, reviewId);
  if (name) await recordActivity(getDb(), manager, "talent_proposal_sent", { text: name });
  revalidatePath(`/manager/reviews/${reviewId}`);
  return { message: "Proposal sent to your people team." };
}
