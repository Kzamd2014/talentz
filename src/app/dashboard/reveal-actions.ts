"use server";

import { getDb } from "@/db";
import { ONLY_OWNERS, requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { revealName } from "@/lib/data/pseudonyms";
import { isUuid } from "@/lib/ids";

export type RevealResult = { name: string; email: string | null } | { error: string };

/**
 * Show an owner the real name behind one code in pseudonymous mode. Each
 * reveal goes in the activity record under the code, never the name.
 */
export async function revealNameAction(kind: "person" | "stakeholder", id: string): Promise<RevealResult> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if ((kind !== "person" && kind !== "stakeholder") || !isUuid(String(id))) return { error: "Not found. Reload the page." };
  const found = await revealName(getDb(), practitioner.orgId, practitioner.userId, kind, id);
  if (!found.ok) return { error: found.reason === "not-owner" ? ONLY_OWNERS : "Not found. Reload the page." };
  await recordActivity(getDb(), practitioner, "name_revealed", { code: found.code });
  return { name: found.name, email: found.email };
}
