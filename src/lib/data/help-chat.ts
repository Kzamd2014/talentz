/**
 * The help chat for practitioners whose organization has an AI key. Everyone
 * else gets the built-in answers, which are worked out in their own browser
 * (src/lib/help/chat.ts). Nothing is saved, neither question nor answer.
 *
 * Off in pseudonymous mode, as in Ask a question: hiding a listed name before
 * asking could show in the answer that the name is on a list.
 */
import type { Db } from "@/db";
import { PROVIDER_INFO } from "@/lib/ai/constants";
import { answerHelpWithAi } from "@/lib/ai/help-chat";
import type { AiClient } from "@/lib/ai/provider";
import { CHAT_LIMIT, type ChatAnswer, chatGuide } from "@/lib/help/chat";
import { listGuides } from "@/lib/help/guides";
import { aiClient, getAiSettingsView } from "./ai";
import { namesToHide } from "./names-to-hide";
import { isPseudonymous } from "./pseudonyms";

/** Whose AI answers in the help chat, or null when the built-in answers are used. */
export async function helpChatAi(db: Db, orgId: string): Promise<string | null> {
  const [settings, pseudonymous] = await Promise.all([getAiSettingsView(db, orgId), isPseudonymous(db, orgId)]);
  if (!settings.provider || pseudonymous) return null;
  return settings.provider === "openai-compatible" ? "the service set in Settings" : PROVIDER_INFO[settings.provider].label;
}

const line = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, CHAT_LIMIT) : "");

/** The AI's answer, or null when the chat should use its built-in one. */
export async function helpChat(db: Db, orgId: string, input: { question: unknown; earlier?: unknown; page?: unknown }, opts: { client?: AiClient; timeoutMs?: number } = {}): Promise<ChatAnswer | null> {
  const question = line(input.question);
  if (!question || (await isPseudonymous(db, orgId))) return null;
  const client = await aiClient(db, orgId, opts.client);
  if (!client) return null;
  const earlier = (Array.isArray(input.earlier) ? input.earlier : []).slice(-3).map(line).filter(Boolean);
  try {
    const guides = listGuides().map(chatGuide);
    const page = guides.find((g) => g.slug === input.page)?.slug ?? null;
    const { blocks, guides: used } = await answerHelpWithAi(client, { question, earlier, page, names: await namesToHide(db, orgId) }, guides, opts.timeoutMs);
    return blocks ? { kind: "ai", blocks, more: used } : null;
  } catch (error) {
    console.error("AI help answer failed:", error instanceof Error ? error.message : "unknown error");
    return null;
  }
}
