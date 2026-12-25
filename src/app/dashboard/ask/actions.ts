"use server";

import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { ask, type Asked } from "@/lib/data/ask";

/** Answer one question from figures the practitioner can already see. `about` is the id of the survey or change it was asked from. Nothing is saved. */
export async function askAction(question: string, about?: string | null): Promise<Asked> {
  const practitioner = await requirePractitioner();
  return ask(getDb(), practitioner.orgId, question, { about });
}
