"use server";

import { revalidatePath } from "next/cache";
import type { ShareState } from "@/components/share/share-panel";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { createImpactShare, turnOffImpactShare } from "@/lib/data/impact-share";
import { MAX_LABEL, MAX_LIVE_SHARES } from "@/lib/data/share-limits";
import { isDemo } from "@/lib/demo";
import { isUuid } from "@/lib/ids";
import { impactShareUrl } from "@/lib/invites/token";

/** What the dashboard showed when the link was asked for. Comes back from the browser, so it is checked again. */
export type ImpactChoice = { period: string; changeId: string | null; group: string | null };

const ERRORS = {
  label: `Say who the link is for, in up to ${MAX_LABEL} characters.`,
  days: "Choose how long the link should work.",
  "too-many": `You already have ${MAX_LIVE_SHARES} working impact links. Turn one off first.`,
  nothing: "There's no change to show for this choice yet, so there's nothing to share.",
} as const;

/** Make a read-only link to the impact figures as they are now. The link is shown once and never stored. */
export async function createImpactShareAction(choice: ImpactChoice, previous: ShareState, formData: FormData): Promise<ShareState> {
  const practitioner = await requirePractitioner();
  if (isDemo()) return { error: "Share links are off in the demo." };
  const changeId = choice?.changeId && isUuid(String(choice.changeId)) ? String(choice.changeId) : null;
  const group = typeof choice?.group === "string" && choice.group ? choice.group : null;
  const label = String(formData.get("label") ?? "");
  const result = await createImpactShare(getDb(), practitioner.orgId, practitioner.userId, {
    label,
    days: Number(formData.get("days")),
    period: String(choice?.period ?? ""),
    changeId,
    group,
  });
  if (!result.ok) return result.reason === "label" ? { labelError: ERRORS.label } : { error: ERRORS[result.reason] };
  await recordActivity(getDb(), practitioner, "impact_shared", { text: label.trim().replace(/\s+/g, " ") });
  revalidatePath("/dashboard/impact");
  return {
    url: impactShareUrl(result.token),
    label: label.trim(),
    expiresAt: result.expiresAt.toISOString(),
    made: (previous.made ?? 0) + 1,
  };
}

/** Turn an impact link off for good. */
export async function turnOffImpactShareAction(shareId: string): Promise<{ ok: boolean }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(shareId))) return { ok: false };
  const { ok, label } = await turnOffImpactShare(getDb(), practitioner.orgId, shareId);
  if (ok) await recordActivity(getDb(), practitioner, "impact_share_turned_off", label ? { text: label } : null);
  revalidatePath("/dashboard/impact");
  return { ok };
}
