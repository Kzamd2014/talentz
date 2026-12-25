"use server";

/**
 * Entering an access code. No sign-in: the code is the permission, as a
 * private link is. Codes are rate-limited per network address.
 */
import { headers } from "next/headers";
import { getDb } from "@/db";
import { codeEntryBlocked, recordCodeTry } from "@/lib/data/code-attempts";
import { lookUpLink } from "@/lib/data/survey";
import { formatCode, normalizeCode } from "@/lib/invites/code";
import { clientIp } from "@/lib/turnstile";
import type { CodeError } from "./messages";

export type CodeState = { error?: CodeError; code?: string; /** The survey to go to. The page adds the language, which is never sent here. */ open?: string };


export async function enterCodeAction(_previous: CodeState, formData: FormData): Promise<CodeState> {
  const typed = String(formData.get("code") ?? "").slice(0, 40);
  const raw = normalizeCode(typed);
  if (!raw) return { code: typed, error: typed.trim() ? "codeFormat" : "codeEmpty" };
  const db = getDb();
  const ip = clientIp(await headers());
  if (await codeEntryBlocked(db, ip)) return { code: typed, error: "tooMany" };
  const link = await lookUpLink(db, raw);
  await recordCodeTry(db, ip, link.state === "invalid");
  if (link.state === "invalid") return { code: typed, error: "codeWrong" };
  if (link.state === "closed") return { code: typed, error: "closed" };
  if (link.state === "used") return { code: typed, error: "codeUsed" };
  return { code: typed, open: `/s/${formatCode(raw)}` };
}
