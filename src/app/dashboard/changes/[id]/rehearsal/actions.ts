"use server";

import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { rehearse } from "@/lib/data/rehearsal";
import { isUuid } from "@/lib/ids";
import type { Rehearsal } from "@/lib/rehearsal/concerns";

export type RehearsalState = { rehearsal?: Rehearsal; error?: string };

/** Guess how a draft announcement may land. Nothing is saved. */
export async function rehearseAction(changeId: string, draft: string): Promise<RehearsalState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(changeId))) return { error: "This change no longer exists." };
  const result = await rehearse(getDb(), practitioner.orgId, changeId, draft);
  return result.ok ? { rehearsal: result.rehearsal } : { error: result.error };
}
