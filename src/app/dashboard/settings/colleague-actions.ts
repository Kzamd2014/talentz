"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { ONLY_OWNERS, requirePractitioner } from "@/lib/auth/session";
import {
  cancelColleagueInvite,
  COLLEAGUE_INVITE_DAYS,
  inviteColleague,
  makeOwner,
  type MemberChange,
  removeColleague,
} from "@/lib/data/colleagues";
import { type ActivityAction, recordActivity } from "@/lib/data/activity";
import { isDemo } from "@/lib/demo";
import { colleagueInviteEmail, sendEmail } from "@/lib/email";
import { isUuid } from "@/lib/ids";
import { colleagueInviteUrl } from "@/lib/invites/token";

export type ColleagueState = { ok?: boolean; error?: string; message?: string; email?: string; role?: string };

const DEMO_OFF = "Inviting colleagues is turned off in the demo.";

const INVITE_ERRORS = {
  "not-owner": ONLY_OWNERS,
  "invalid-email": "Enter a valid email address.",
  "invalid-role": "Choose practitioner or manager.",
  "already-member": "That person is already in your organization.",
  "other-org":
    "That person already uses Talentz with another organization. Each person can belong to one organization, so they would need to leave it first.",
} as const;

/** Email a colleague a link to join the organization. Owners only. */
export async function inviteColleagueAction(_prev: ColleagueState, form: FormData): Promise<ColleagueState> {
  const practitioner = await requirePractitioner();
  if (isDemo()) return { error: DEMO_OFF };
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  const typed = String(form.get("email") ?? "");
  const role = String(form.get("role") ?? "practitioner");
  const result = await inviteColleague(getDb(), practitioner.orgId, practitioner.userId, typed, role);
  if (!result.ok) return { error: INVITE_ERRORS[result.reason], email: typed, role };
  try {
    await sendEmail(
      colleagueInviteEmail({
        to: result.email,
        url: colleagueInviteUrl(result.token),
        orgName: result.orgName,
        inviterEmail: practitioner.email,
        days: COLLEAGUE_INVITE_DAYS,
        role: result.role,
      }),
    );
  } catch (error) {
    console.error("Could not send colleague invite", error);
    revalidatePath("/dashboard/settings");
    return { error: "The invite was saved but the email couldn't be sent. Try inviting them again in a minute.", email: typed };
  }
  await recordActivity(getDb(), practitioner, "colleague_invited", { colleagueEmail: result.email });
  revalidatePath("/dashboard/settings");
  const as = result.role === "manager" ? " as a manager" : "";
  return { ok: true, message: `Invite sent to ${result.email}${as}. The link works for ${COLLEAGUE_INVITE_DAYS} days.` };
}

const CHANGE_ERRORS: Record<Exclude<MemberChange, "ok">, string> = {
  "not-owner": ONLY_OWNERS,
  "not-found": "That person isn't in your organization any more. Reload the page.",
  self: "You can't remove yourself. Ask another owner to do it.",
  "last-owner": "Your organization needs at least one owner. Make someone else an owner first.",
  manager: "Managers can't be made owners. To give them the full dashboard, remove them and invite them again as a practitioner.",
};

async function change(
  run: (orgId: string, userId: string) => Promise<MemberChange>,
  targetId: string,
  action: ActivityAction,
): Promise<ColleagueState> {
  const practitioner = await requirePractitioner();
  if (isDemo()) return { error: DEMO_OFF };
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (typeof targetId !== "string" || !targetId || targetId.length > 100) return { error: CHANGE_ERRORS["not-found"] };
  const result = await run(practitioner.orgId, practitioner.userId);
  if (result === "ok") await recordActivity(getDb(), practitioner, action, { colleagueId: targetId });
  revalidatePath("/dashboard/settings");
  return result === "ok" ? { ok: true } : { error: CHANGE_ERRORS[result] };
}

/** Remove a colleague. They lose access on their next request. Owners only. */
export async function removeColleagueAction(targetId: string): Promise<ColleagueState> {
  return change((orgId, userId) => removeColleague(getDb(), orgId, userId, targetId), targetId, "colleague_removed");
}

/** Make a practitioner an owner. Owners only. */
export async function makeOwnerAction(targetId: string): Promise<ColleagueState> {
  return change((orgId, userId) => makeOwner(getDb(), orgId, userId, targetId), targetId, "colleague_made_owner");
}

/** Withdraw an invite that hasn't been accepted. Owners only. */
export async function cancelColleagueInviteAction(inviteId: string): Promise<ColleagueState> {
  const practitioner = await requirePractitioner();
  if (isDemo()) return { error: DEMO_OFF };
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (!isUuid(String(inviteId))) return { error: "That invite was already used or withdrawn." };
  const withdrawn = await cancelColleagueInvite(getDb(), practitioner.orgId, practitioner.userId, inviteId);
  if (withdrawn) await recordActivity(getDb(), practitioner, "colleague_invite_withdrawn", { colleagueEmail: withdrawn });
  revalidatePath("/dashboard/settings");
  return withdrawn ? { ok: true } : { error: "That invite was already used or withdrawn." };
}
