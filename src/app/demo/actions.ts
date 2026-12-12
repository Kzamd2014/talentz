"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { getAuth } from "@/lib/auth/config";
import { getSignedInUser } from "@/lib/auth/session";
import { deleteOldDemos, MAX_DEMOS_PER_DAY, recentDemoCount, setUpDemoOrg } from "@/lib/data/demo";
import { isDemo, isDemoEmail } from "@/lib/demo";

export type DemoState = { error?: string };

/** "Try the demo": sign in without an email and get an organization with sample data. */
export async function startDemo(): Promise<DemoState> {
  if (!isDemo()) redirect("/sign-in");
  const db = getDb();

  // Already signed in (for example, a second click, or coming back to the
  // home page during a demo): carry on with the same account. Signing in
  // anonymously again would be refused.
  const signedIn = await getSignedInUser();
  if (signedIn) {
    if (!signedIn.orgId) {
      if (!isDemoEmail(signedIn.email)) redirect("/welcome");
      await setUpDemoOrg(db, signedIn.id);
    }
    redirect("/dashboard");
  }

  try {
    await deleteOldDemos(db);
    if ((await recentDemoCount(db)) >= MAX_DEMOS_PER_DAY) {
      return { error: "The demo is very busy today. Please try again tomorrow." };
    }
    const { user } = await getAuth().api.signInAnonymous({ headers: await headers() });
    await setUpDemoOrg(db, user.id);
  } catch (error) {
    console.error("Could not start the demo", error);
    return { error: "Sorry, the demo couldn't start. Please try again in a minute." };
  }
  redirect("/dashboard");
}
