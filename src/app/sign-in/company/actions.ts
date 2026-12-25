"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { cleanEmail } from "@/lib/data/colleagues";
import { serviceForEmail } from "@/lib/data/company-sign-in";
import { attemptCookie, packAttempt, returnUrl } from "@/lib/sso/attempt";
import { startAtService } from "@/lib/sso/oidc";

export type CompanySignInState = { error?: string; email?: string };

/** Send someone to their organization's own sign-in service, found by the domain of their address. */
export async function startCompanySignIn(_previous: CompanySignInState, form: FormData): Promise<CompanySignInState> {
  const typed = String(form.get("email") ?? "").trim().slice(0, 300);
  const email = cleanEmail(typed);
  if (!email) return { error: "Enter a valid email address.", email: typed };
  let url: string;
  try {
    const service = await serviceForEmail(getDb(), email);
    if (!service) return { error: "Company sign-in isn't set up for that address. Go back and try your email instead. If your organization requires company sign-in, ask an owner of its Talentz for help.", email };
    const started = await startAtService(service, returnUrl(service.orgId), email);
    (await cookies()).set(attemptCookie(packAttempt({ ...started.attempt, orgId: service.orgId, version: service.version })));
    url = started.url;
  } catch (error) {
    // The name only: details can hold the service's own words.
    console.error("Could not start company sign-in", error instanceof Error ? error.name : "");
    return { error: "We couldn't reach your organization's sign-in service just now. Try again in a few minutes, or go back and try your email. If your organization requires company sign-in, ask an owner of its Talentz for help.", email };
  }
  redirect(url);
}
