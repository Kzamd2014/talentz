"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getDb } from "@/db";
import { getAuth } from "@/lib/auth/config";
import { getSignedInUser } from "@/lib/auth/session";
import { deleteOldDemos, type DemoView, MAX_DEMOS_PER_DAY, recentDemoCount, setUpDemoOrg } from "@/lib/data/demo";
import { isDemo, isDemoEmail } from "@/lib/demo";

export type DemoState = { error?: string };

/**
 * "Try the demo": sign in without an email and get an organization with
 * sample data, as a practitioner or as the sample team's manager.
 */
export async function startDemo(view: DemoView = "practitioner"): Promise<DemoState> {
  if (!isDemo()) redirect("/sign-in");
  const as: DemoView = view === "manager" ? "manager" : "practitioner";
  const home = as === "manager" ? "/manager" : "/dashboard";
  const db = getDb();

  // Already signed in (for example, a second click, or coming back to the
  // home page during a demo): carry on with the same account. Signing in
  // anonymously again would be refused.
  const signedIn = await getSignedInUser();
  if (signedIn) {
    if (!signedIn.orgId) {
      if (!isDemoEmail(signedIn.email)) redirect("/welcome");
      await setUpDemoOrg(db, signedIn.id, as);
      redirect(home);
    }
    // Already set up: their own role decides where they land.
    redirect(signedIn.role === "manager" ? "/manager" : "/dashboard");
  }

  // Nobody needs to wait for earlier demos to be cleared.
  after(() => deleteOldDemos(db).catch((error) => console.error("Could not delete old demos", error)));

  try {
    if ((await recentDemoCount(db)) >= MAX_DEMOS_PER_DAY) {
      return { error: "The demo is very busy today. Please try again tomorrow." };
    }
    const { user } = await getAuth().api.signInAnonymous({ headers: await headers() });
    await setUpDemoOrg(db, user.id, as);
  } catch (error) {
    console.error("Could not start the demo", error);
    return { error: "Sorry, the demo couldn't start. Please try again in a minute." };
  }
  redirect(home);
}
