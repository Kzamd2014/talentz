"use server";

/**
 * Survey actions for respondents. No sign-in: the private link's token is
 * the only permission, and it is checked again on every call.
 */
import { getDb } from "@/db";
import { saveProgress, submitResponse } from "@/lib/data/survey";

export type SaveState = { ok: boolean; message?: string };
export type SubmitState =
  | { ok: true }
  | { ok: false; message: string; missing?: string[]; done?: boolean };

const STOPPED: Record<"invalid" | "closed" | "used", string> = {
  invalid: "This link no longer works, so your answers couldn't be saved.",
  closed: "This survey has closed, so your answers couldn't be saved.",
  used: "Answers from this link have already been sent.",
};

export async function saveProgressAction(token: string, answers: unknown): Promise<SaveState> {
  const result = await saveProgress(getDb(), String(token), answers);
  return result === "saved" ? { ok: true } : { ok: false, message: STOPPED[result] };
}

export async function submitAction(token: string, answers: unknown): Promise<SubmitState> {
  const result = await submitResponse(getDb(), String(token), answers);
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
