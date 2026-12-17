"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { saveSelfRating, suggestRater } from "@/lib/data/feedback";
import { readRaterGroup } from "@/lib/feedback/groups";
import { validatePerson } from "@/lib/people/validate";
import type { SaveState, SubmitState } from "@/app/s/[token]/actions";

export type SuggestState = { error?: string; fieldErrors?: { email?: string; group?: string }; message?: string; saved?: number };

/**
 * The person suggests someone to give them feedback. No sign-in: the private
 * link is the key. The reply is the same whether or not that person was
 * already invited.
 */
export async function suggestRaterAction(token: string, prev: SuggestState, form: FormData): Promise<SuggestState> {
  const checked = validatePerson({ name: "x", email: form.get("email") });
  const group = readRaterGroup(String(form.get("group") ?? ""));
  const fieldErrors: SuggestState["fieldErrors"] = {};
  if (!checked.ok) fieldErrors.email = "Enter their work email address.";
  if (!group) fieldErrors.group = "Choose how they work with you.";
  if (!checked.ok || !group) return { fieldErrors, saved: prev.saved };
  const result = await suggestRater(getDb(), String(token), { email: checked.person.email, group });
  if (result === "invalid") return { error: "This link no longer works. Ask the person who sent it for a new one.", saved: prev.saved };
  if (result === "closed") return { error: "This 360 has closed, so it can't take more suggestions.", saved: prev.saved };
  if (result === "self") return { fieldErrors: { email: "That's your own email. You rate yourself below instead." }, saved: prev.saved };
  if (result === "too-many") return { error: "You've suggested as many people as this page takes.", saved: prev.saved };
  revalidatePath(`/f/${token}`);
  return { message: `Thanks. ${checked.person.email} was sent to your people team to approve.`, saved: (prev.saved ?? 0) + 1 };
}

const SELF_STOPPED: Record<"invalid" | "closed", string> = {
  invalid: "This link no longer works, so your ratings couldn't be saved.",
  closed: "This 360 has closed, so your ratings couldn't be saved.",
};

/** The person saves their own ratings as they go. Bound to their link on the page. */
export async function saveSelfRatingAction(token: string, answers: unknown): Promise<SaveState> {
  const result = await saveSelfRating(getDb(), String(token), answers, false);
  if (result.ok) return { ok: true };
  return { ok: false, message: result.reason === "missing" ? "Your ratings couldn't be saved." : SELF_STOPPED[result.reason] };
}

/** The person sends their own ratings. They can change and send them again until the 360 closes. */
export async function submitSelfRatingAction(token: string, answers: unknown): Promise<SubmitState> {
  const result = await saveSelfRating(getDb(), String(token), answers, true);
  if (result.ok) {
    revalidatePath(`/f/${token}`);
    return { ok: true };
  }
  if (result.reason === "missing") {
    const n = result.missing.length;
    return {
      ok: false,
      missing: result.missing,
      message: `Please rate ${n === 1 ? "1 more statement" : `${n} more statements`} before sending. They're marked below.`,
    };
  }
  return { ok: false, done: true, message: SELF_STOPPED[result.reason] };
}
