"use server";

import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { helpChat, helpChatAi } from "@/lib/data/help-chat";
import type { ChatAnswer } from "@/lib/help/chat";

/** The name of the AI provider that answers in the help chat, or null for the built-in answers. */
export async function helpChatAiAction(): Promise<string | null> {
  const practitioner = await requirePractitioner();
  return helpChatAi(getDb(), practitioner.orgId);
}

/** An answer written by the organization's AI from the Help guides, or null. Nothing is saved. */
export async function helpChatAction(question: string, earlier: string[], page: string | null): Promise<ChatAnswer | null> {
  const practitioner = await requirePractitioner();
  return helpChat(getDb(), practitioner.orgId, { question, earlier, page });
}
