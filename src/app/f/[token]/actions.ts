"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { suggestRater } from "@/lib/data/feedback";
import { readRaterGroup } from "@/lib/feedback/groups";
import { validatePerson } from "@/lib/people/validate";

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
