"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { getAuth } from "@/lib/auth/config";
import { getSignedInUser } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { acceptColleagueInvite } from "@/lib/data/colleagues";

export type JoinState = { error?: string };

const REFUSED = {
  invalid: "This invite link doesn't work. Ask the colleague who invited you for a new one.",
  expired: "This invite has expired. Ask the colleague who invited you for a new one.",
  used: "This invite has already been used. Sign in with the invited email address.",
  "other-org":
    "Your email address already belongs to another organization on Talentz. Each person can belong to one organization.",
} as const;

/**
 * Join the organization, then sign in. The link was emailed to the invited
 * address, and only that address gets a sign-in link, so a forwarded invite
 * gives nobody else access.
 */
export async function acceptInviteAction(token: string): Promise<JoinState> {
  const result = await acceptColleagueInvite(getDb(), String(token));
  if (!result.ok) return { error: REFUSED[result.reason] };
  await recordActivity(getDb(), { orgId: result.orgId, userId: result.userId, email: result.email }, "colleague_joined");

  // Managers have their own home; everyone else lands on the dashboard.
  const home = result.role === "manager" ? "/manager" : "/dashboard";
  const signedIn = await getSignedInUser();
  if (signedIn?.email === result.email) redirect(home);

  try {
    await getAuth().api.signInMagicLink({
      body: { email: result.email, callbackURL: home, errorCallbackURL: "/sign-in/link-expired" },
      headers: await headers(),
    });
  } catch (error) {
    console.error("Could not send sign-in link after joining", error);
    return { error: "You've joined, but we couldn't send your sign-in email. Sign in from the sign-in page in a minute." };
  }
  redirect("/sign-in/check-email");
}
