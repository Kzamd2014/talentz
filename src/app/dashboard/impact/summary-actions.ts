"use server";

import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { draftImpactSummary } from "@/lib/data/impact-summary";
import { isUuid } from "@/lib/ids";
import { periodFor, periodStart } from "@/lib/impact/periods";
import type { ImpactChoice } from "./share-actions";

export type ImpactSummaryState = { error?: string; paragraphs?: string[]; source?: "ai" | "bundled"; notice?: string };

/** A short summary of what moved, for the figures chosen on the page: by the org's AI if set up, else Talentz's own sentences. A team's figures never go to AI (draftImpactSummary). Not saved. */
export async function draftImpactSummaryAction(choice: ImpactChoice): Promise<ImpactSummaryState> {
  const practitioner = await requirePractitioner();
  const period = periodFor(String(choice?.period ?? ""));
  const draft = await draftImpactSummary(getDb(), practitioner.orgId, {
    from: periodStart(period.months),
    changeId: choice?.changeId && isUuid(String(choice.changeId)) ? String(choice.changeId) : null,
    group: typeof choice?.group === "string" && choice.group ? choice.group : null,
  });
  if (!draft.ok) return { error: "There's no change to summarize for this choice yet." };
  return { paragraphs: draft.paragraphs, source: draft.source, notice: draft.notice };
}
