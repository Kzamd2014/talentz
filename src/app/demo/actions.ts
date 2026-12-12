"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { getAuth } from "@/lib/auth/config";
import { deleteOldDemos, MAX_DEMOS_PER_DAY, recentDemoCount, setUpDemoOrg } from "@/lib/data/demo";
import { isDemo } from "@/lib/demo";

export type DemoState = { error?: string };

/** "Try the demo": sign in without an email and get an organization with sample data. */
export async function startDemo(): Promise<DemoState> {
  if (!isDemo()) redirect("/sign-in");
  const db = getDb();
  await deleteOldDemos(db);
  if ((await recentDemoCount(db)) >= MAX_DEMOS_PER_DAY) {
    return { error: "The demo is very busy today. Please try again tomorrow." };
  }
  const { user } = await getAuth().api.signInAnonymous({ headers: await headers() });
  await setUpDemoOrg(db, user.id);
  redirect("/dashboard");
}
