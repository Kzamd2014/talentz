"use server";

/**
 * Survey actions for respondents. No sign-in: the private link's token is
 * the only permission, and it is checked again on every call.
 */
import { headers } from "next/headers";
import { getDb } from "@/db";
import { codeEntryBlocked, recordCodeTry } from "@/lib/data/code-attempts";
import { saveProgress, submitResponse } from "@/lib/data/survey";
import { fill } from "@/lib/i18n/fill";
import { en } from "@/lib/i18n/respondent/en";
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

/**
 * A database error repeats every value of the query, here someone's answers and
 * their link's id, and Next.js logs whatever an action throws. So neither the
 * log nor the new error has any of it. The page keeps the answers and tries again.
 */
async function withoutDetails<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch {
    console.error("Could not save or send survey answers");
    throw new Error("Could not save or send survey answers");
  }
}

/** Why answers can't be saved or sent. The page has the words for each in the reader's language. */
export type StopReason = "invalid" | "closed" | "used" | "code";
export type SaveState = { ok: boolean; reason?: StopReason; message?: string };
export type SubmitState =
  | { ok: true }
  | { ok: false; reason?: Exclude<StopReason, "code"> | "missing"; message: string; missing?: string[]; done?: boolean };

// English, for a page loaded before an update that doesn't know the reasons.
const STOPPED: Record<StopReason, string> = {
  invalid: en.stoppedInvalid,
  closed: en.stoppedClosed,
  used: en.stoppedUsed,
  code: en.codeNoSaving,
};

export async function saveProgressAction(token: string, answers: unknown): Promise<SaveState> {
  const result = await withCodeLimit(String(token), () => withoutDetails(() => saveProgress(getDb(), String(token), answers)), (r) => r === "invalid", "invalid" as const);
  return result === "saved" ? { ok: true } : { ok: false, reason: result, message: STOPPED[result] };
}

export async function submitAction(token: string, answers: unknown): Promise<SubmitState> {
  const result = await withCodeLimit(
    String(token),
    () => withoutDetails(() => submitResponse(getDb(), String(token), answers)),
    (r) => !r.ok && r.reason === "invalid",
    { ok: false, reason: "invalid" } as const,
  );
  if (result.ok) return { ok: true };
  if (result.reason === "missing") {
    const n = result.missing.length;
    return {
      ok: false,
      reason: "missing",
      missing: result.missing,
      message: n === 1 ? en.missingOne : fill(en.missingMany, { n }),
    };
  }
  return { ok: false, done: true, reason: result.reason, message: STOPPED[result.reason] };
}
