"use server";

/**
 * Entering an access code. No sign-in: the code is the permission, as a
 * private link is. Codes are rate-limited per network address.
 */
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { codeEntryBlocked, recordCodeTry } from "@/lib/data/code-attempts";
import { lookUpLink } from "@/lib/data/survey";
import { formatCode, normalizeCode } from "@/lib/invites/code";
import { clientIp } from "@/lib/turnstile";

export type CodeState = { error?: string; code?: string };

export const TOO_MANY_TRIES = "Too many codes were tried from here. Please wait 15 minutes, then try again.";

export async function enterCodeAction(_previous: CodeState, formData: FormData): Promise<CodeState> {
  const typed = String(formData.get("code") ?? "").slice(0, 40);
  const raw = normalizeCode(typed);
  if (!raw) {
    return {
      code: typed,
      error: typed.trim()
        ? "That doesn't look like a code. Codes have 10 letters and numbers, like K7MQ2-XR4TB."
        : "Type the code from your card.",
    };
  }
  const db = getDb();
  const ip = clientIp(await headers());
  if (await codeEntryBlocked(db, ip)) return { code: typed, error: TOO_MANY_TRIES };
  const link = await lookUpLink(db, raw);
  await recordCodeTry(db, ip, link.state === "invalid");
  if (link.state === "invalid") {
    return { code: typed, error: "That code doesn't work. Check each letter and number against your card and try again." };
  }
  if (link.state === "closed") return { code: typed, error: "This survey is closed. It's no longer taking answers." };
  if (link.state === "used") return { code: typed, error: "This code has already been used to send answers. Thank you." };
  redirect(`/s/${formatCode(raw)}`);
}
