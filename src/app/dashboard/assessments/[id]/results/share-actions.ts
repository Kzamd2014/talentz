"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { createShare, MAX_LABEL, MAX_LIVE_SHARES, turnOffShare } from "@/lib/data/shares";
import { isDemo } from "@/lib/demo";
import { isUuid } from "@/lib/ids";
import { reportShareUrl } from "@/lib/invites/token";

export type ShareState = { error?: string; labelError?: string; url?: string; label?: string; expiresAt?: string; made?: number };

const ERRORS = {
  "not-found": "This assessment no longer exists.",
  draft: "Open the assessment before sharing its report.",
  label: `Say who the link is for, in up to ${MAX_LABEL} characters.`,
  days: "Choose how long the link should work.",
  "too-many": `This report already has ${MAX_LIVE_SHARES} working links. Turn one off first.`,
} as const;

/** Make a read-only link to the report. The link is shown once and never stored. */
export async function createShareAction(assessmentId: string, previous: ShareState, formData: FormData): Promise<ShareState> {
  const practitioner = await requirePractitioner();
  if (isDemo()) return { error: "Share links are off in the demo." };
  if (!isUuid(String(assessmentId))) return { error: ERRORS["not-found"] };
  const result = await createShare(getDb(), practitioner.orgId, practitioner.userId, assessmentId, {
    label: String(formData.get("label") ?? ""),
    days: Number(formData.get("days")),
  });
  if (!result.ok) return result.reason === "label" ? { labelError: ERRORS.label } : { error: ERRORS[result.reason] };
  await recordActivity(getDb(), practitioner, "report_shared", { assessmentId });
  revalidatePath(`/dashboard/assessments/${assessmentId}/results`);
  return {
    url: reportShareUrl(result.token),
    label: String(formData.get("label") ?? "").trim(),
    expiresAt: result.expiresAt.toISOString(),
    made: (previous.made ?? 0) + 1,
  };
}

/** Turn a link off for good. */
export async function turnOffShareAction(assessmentId: string, shareId: string): Promise<{ ok: boolean }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId)) || !isUuid(String(shareId))) return { ok: false };
  const ok = await turnOffShare(getDb(), practitioner.orgId, assessmentId, shareId);
  if (ok) await recordActivity(getDb(), practitioner, "report_share_turned_off", { assessmentId });
  revalidatePath(`/dashboard/assessments/${assessmentId}/results`);
  return { ok };
}
