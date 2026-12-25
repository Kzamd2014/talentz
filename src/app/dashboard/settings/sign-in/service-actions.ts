"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { ONLY_OWNERS, requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { removeCompanySignIn, requireCompanySignIn, saveCompanySignIn, serviceForTrial, switchCompanySignIn, unlinkCompanySignIn } from "@/lib/data/company-sign-in";
import { isDemo } from "@/lib/demo";
import { attemptCookie, packAttempt, returnUrl } from "@/lib/sso/attempt";
import { startAtService } from "@/lib/sso/oidc";

const PAGE = "/dashboard/settings/sign-in";
const DEMO_OFF = "Company sign-in is turned off in the demo.";
const GONE = "Company sign-in isn't set up any more. Reload the page.";

export type ServiceState = { error?: string; field?: "issuer" | "clientId" | "clientSecret"; message?: string; issuer?: string; clientId?: string };

export async function saveServiceAction(_prev: ServiceState, form: FormData): Promise<ServiceState> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (isDemo()) return { error: DEMO_OFF };
  const text = (name: string) => String(form.get(name) ?? "").slice(0, 1200);
  const typed = { issuer: text("issuer"), clientId: text("clientId") };
  const result = await saveCompanySignIn(getDb(), practitioner, { ...typed, clientSecret: text("clientSecret") });
  if (!result.ok) {
    const [error, field] = (
      {
        "not-owner": [ONLY_OWNERS, undefined],
        "bad-issuer": ["Enter the service's address, starting with https://. It has to be reachable from the internet.", "issuer"],
        "shared-issuer": ["That Microsoft address is shared by every organization. Use your own: https://login.microsoftonline.com/ followed by your directory (tenant) ID and /v2.0.", "issuer"],
        "bad-client-id": ["Enter the client ID your service gave to Talentz.", "clientId"],
        "bad-secret": ["That client secret can't be right: it is too long or has spaces in it.", "clientSecret"],
        "secret-needed": ["Enter the client secret. A saved secret is only kept while the address and client ID stay the same.", "clientSecret"],
      } as const
    )[result.reason];
    return { ...typed, error, field };
  }
  await recordActivity(getDb(), practitioner, "company_sign_in_saved");
  revalidatePath(PAGE);
  return { message: "Saved. Now try it." };
}

/** Send an owner to the service and back, to check the settings before anyone relies on them. */
export async function startTrialAction(): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (isDemo()) return { error: DEMO_OFF };
  let url: string;
  try {
    const service = await serviceForTrial(getDb(), practitioner.orgId);
    if (!service) return { error: "The saved settings can't be read. Enter the client secret again and save." };
    const started = await startAtService(service, returnUrl(service.orgId));
    (await cookies()).set(attemptCookie(packAttempt({ ...started.attempt, orgId: service.orgId, version: service.version, trialBy: practitioner.userId })));
    url = started.url;
  } catch (error) {
    // The name only: details can hold the service's own words.
    console.error("Could not start a company sign-in trial", error instanceof Error ? error.name : "");
    return { error: "We couldn't read the service's settings at that address. Check that the address is exactly what your service calls the issuer, then try again." };
  }
  redirect(url);
}

export async function switchServiceAction(on: boolean): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (isDemo()) return { error: DEMO_OFF };
  const result = await switchCompanySignIn(getDb(), practitioner, on === true);
  if (result !== "ok") {
    return { error: { "not-owner": ONLY_OWNERS, "not-set-up": GONE, "not-tested": "Try the settings first.", "no-domain": "Prove an email domain first." }[result] };
  }
  await recordActivity(getDb(), practitioner, on === true ? "company_sign_in_on" : "company_sign_in_off");
  revalidatePath(PAGE);
  return {};
}

export async function requireServiceAction(required: boolean): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (isDemo()) return { error: DEMO_OFF };
  const result = await requireCompanySignIn(getDb(), practitioner, required === true);
  if (result !== "ok") {
    return { error: { "not-owner": ONLY_OWNERS, "not-on": "Turn on company sign-in first.", "no-domain": "Prove an email domain first." }[result] };
  }
  await recordActivity(getDb(), practitioner, required === true ? "company_sign_in_required" : "company_sign_in_optional");
  revalidatePath(PAGE);
  return {};
}

export async function removeServiceAction(): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (isDemo()) return { error: DEMO_OFF };
  if (!(await removeCompanySignIn(getDb(), practitioner))) return { error: GONE };
  await recordActivity(getDb(), practitioner, "company_sign_in_removed");
  revalidatePath(PAGE);
  return {};
}

export async function unlinkServiceAction(): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (isDemo()) return { error: DEMO_OFF };
  if (!(await unlinkCompanySignIn(getDb(), practitioner))) return { error: ONLY_OWNERS };
  await recordActivity(getDb(), practitioner, "company_sign_in_unlinked");
  revalidatePath(PAGE);
  return {};
}
