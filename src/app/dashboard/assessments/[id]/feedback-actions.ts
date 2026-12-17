"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { draft360Summary } from "@/lib/data/ai-drafts";
import { decideSuggestion, issueSubjectLink } from "@/lib/data/feedback";
import { addGoalFrom360 } from "@/lib/data/feedback-report";
import { isPseudonymous } from "@/lib/data/pseudonyms";
import { isDemo } from "@/lib/demo";
import { feedbackLinkEmail, sendEmail } from "@/lib/email";
import { isUuid } from "@/lib/ids";
import { feedbackUrl } from "@/lib/invites/token";

const GONE = "This 360 no longer exists. Reload the page.";
const ONLY_OWNERS_WHILE_PSEUDONYMOUS =
  "While pseudonymous mode is on, only an owner can make a link to the person's own page, because it shows their name.";

export type SubjectLinkState = { error?: string; message?: string; url?: string };

/**
 * Give the person a new link to their own 360 page (to suggest raters and
 * rate themselves), by email or to copy. Any earlier link stops working.
 */
export async function sendSubjectLinkAction(assessmentId: string, how: "email" | "copy"): Promise<SubjectLinkState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId)) || (how !== "email" && how !== "copy")) return { error: GONE };
  if (how === "email" && isDemo()) return { error: 'Emails are turned off in the demo. Use "Copy a link" to open the page yourself.' };
  const hidden = await isPseudonymous(getDb(), practitioner.orgId);
  if (hidden && practitioner.role !== "owner") return { error: ONLY_OWNERS_WHILE_PSEUDONYMOUS };
  const result = await issueSubjectLink(getDb(), practitioner.orgId, assessmentId);
  if (!result.ok) return { error: result.reason === "closed" ? "This 360 is closed." : GONE };
  revalidatePath(`/dashboard/assessments/${assessmentId}/people`);
  // The page and email show the person's name: in pseudonymous mode that is a reveal, recorded under the code.
  if (hidden) await recordActivity(getDb(), practitioner, "name_revealed", { code: result.code });
  const url = feedbackUrl(result.token);
  if (how === "copy") return { url, message: "Here is a new link to send them. Any earlier link no longer works." };
  try {
    await sendEmail(feedbackLinkEmail({ to: result.email, url, orgName: result.orgName, name: result.name }));
  } catch (error) {
    console.error("Could not send 360 link email", error instanceof Error ? error.message : error);
    return { error: "The email couldn't be sent just now. Try again, or copy a link instead." };
  }
  return { message: `A new link was emailed to ${hidden ? "them" : result.email}. Any earlier link no longer works.` };
}

/** Approve a rater the person suggested (they are added, not yet sent a link) or decline them. */
export async function decideSuggestionAction(assessmentId: string, suggestionId: string, approve: boolean): Promise<{ error?: string; message?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId)) || !isUuid(String(suggestionId))) return { error: GONE };
  const result = await decideSuggestion(getDb(), practitioner.orgId, assessmentId, suggestionId, approve === true);
  if (!result.ok) return { error: result.reason === "closed" ? "This 360 is closed." : "That suggestion was already handled. Reload the page." };
  revalidatePath(`/dashboard/assessments/${assessmentId}/people`);
  return { message: approve === true ? (result.added ? "Added to the raters. Send links when you're ready." : "Already a rater.") : "Declined." };
}

const GOAL_WORDS = {
  added: "Added to their development plan.",
  already: "Already in their development plan.",
  "not-ready": "The report isn't ready yet.",
  "not-found": GONE,
  "no-plan": "They have no open development plan.",
} as const;

/** Turn a 360 competency into a goal on the person's open plan, starting one if needed. */
export async function addGoalFrom360Action(assessmentId: string, competencyId: string): Promise<{ message?: string; error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId)) || !isUuid(String(competencyId))) return { error: GONE };
  const result = await addGoalFrom360(getDb(), practitioner.orgId, assessmentId, competencyId, { createPlan: true });
  if (!result.ok) return { error: GOAL_WORDS[result.reason] };
  revalidatePath("/dashboard/plans");
  return { message: result.added ? GOAL_WORDS.added : GOAL_WORDS.already };
}

export type SummaryDraftState = { error?: string; paragraphs?: string[]; source?: "ai" | "bundled"; notice?: string };

/** A plain-language summary of a 360 report to read and edit: by the org's AI if set up, else Talentz's own wording. Not saved. */
export async function draft360SummaryAction(assessmentId: string): Promise<SummaryDraftState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: GONE };
  const draft = await draft360Summary(getDb(), practitioner.orgId, assessmentId);
  if (!draft.ok) return { error: draft.reason === "not-ready" ? "The report isn't ready yet." : GONE };
  return { paragraphs: draft.paragraphs, source: draft.source, notice: draft.notice };
}
