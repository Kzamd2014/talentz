"use server";

/**
 * Survey actions for respondents. No sign-in: the private link's token is
 * the only permission, and it is checked again on every call.
 */
import { headers } from "next/headers";
import { getDb } from "@/db";
import { codeEntryBlocked, recordCodeTry } from "@/lib/data/code-attempts";
import { saveProgress, submitResponse } from "@/lib/data/survey";
import { looksLikeCode } from "@/lib/invites/code";
import { clientIp } from "@/lib/turnstile";

/**
 * Access codes are rate-limited: every use here counts like one typed on
 * /code, and a blocked address is refused before any lookup.
 */
async function withCodeLimit<T>(token: string, run: () => Promise<T>, wrong: (result: T) => boolean, blocked: T): Promise<T> {
  if (!looksLikeCode(token)) return run();
  const db = getDb();
  const ip = clientIp(await headers());
  if (await codeEntryBlocked(db, ip)) return blocked;
  const result = await run();
  await recordCodeTry(db, ip, wrong(result));
  return result;
}

export type SaveState = { ok: boolean; message?: string };
export type SubmitState =
  | { ok: true }
  | { ok: false; message: string; missing?: string[]; done?: boolean };

const NOT_SAVED_FOR_CODES = "Answers from a code aren't saved part way. Send them when you're done.";

const STOPPED: Record<"invalid" | "closed" | "used", string> = {
  invalid: "This link no longer works, so your answers couldn't be saved.",
  closed: "This survey has closed, so your answers couldn't be saved.",
  used: "Answers from this link have already been sent.",
};

export async function saveProgressAction(token: string, answers: unknown): Promise<SaveState> {
  const result = await withCodeLimit(String(token), () => saveProgress(getDb(), String(token), answers), (r) => r === "invalid", "invalid" as const);
  if (result === "code") return { ok: false, message: NOT_SAVED_FOR_CODES };
  return result === "saved" ? { ok: true } : { ok: false, message: STOPPED[result] };
}

export async function submitAction(token: string, answers: unknown): Promise<SubmitState> {
  const result = await withCodeLimit(
    String(token),
    () => submitResponse(getDb(), String(token), answers),
    (r) => !r.ok && r.reason === "invalid",
    { ok: false, reason: "invalid" } as const,
  );
  if (result.ok) return { ok: true };
  if (result.reason === "missing") {
    const n = result.missing.length;
    return {
      ok: false,
      missing: result.missing,
      message: `Please answer ${n === 1 ? "1 more statement" : `${n} more statements`} before sending. They're marked below.`,
    };
  }
  return { ok: false, done: true, message: STOPPED[result.reason] };
}
