"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { getSignedInUser } from "@/lib/auth/session";
import { cleanOrgName, createOrganizationForUser, ORG_NAME_MAX } from "@/lib/data/organizations";

export type WelcomeState = { error?: string; name?: string };

/** First sign-in: name the organization and create it. */
export async function createOrganization(
  _previous: WelcomeState,
  formData: FormData,
): Promise<WelcomeState> {
  const signedIn = await getSignedInUser();
  if (!signedIn) redirect("/sign-in");
  if (signedIn.orgId) redirect("/dashboard");

  const raw = formData.get("name");
  const name = cleanOrgName(raw);
  if (!name) {
    return {
      error: `Enter your organization's name (up to ${ORG_NAME_MAX} characters).`,
      name: typeof raw === "string" ? raw : "",
    };
  }

  await createOrganizationForUser(getDb(), signedIn.id, name);
  redirect("/dashboard");
}
