"use server";

import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { ask, type Asked } from "@/lib/data/ask";

/** Answer one question from figures the practitioner can already see. Nothing is saved. */
export async function askAction(question: string): Promise<Asked> {
  const practitioner = await requirePractitioner();
  return ask(getDb(), practitioner.orgId, question);
}
