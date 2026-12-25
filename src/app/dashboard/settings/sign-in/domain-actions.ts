"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { ONLY_OWNERS, requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { addDomain, MAX_DOMAINS, removeDomain, verifyDomain } from "@/lib/data/domains";
import { isDemo } from "@/lib/demo";
import { isUuid } from "@/lib/ids";

const PAGE = "/dashboard/settings/sign-in";
const DEMO_OFF = "Company sign-in is turned off in the demo.";
const GONE = "That domain is no longer on your list. Reload the page.";

export type DomainState = { error?: string; message?: string; value?: string };

export async function addDomainAction(_prev: DomainState, form: FormData): Promise<DomainState> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (isDemo()) return { error: DEMO_OFF };
  const value = String(form.get("domain") ?? "").slice(0, 300);
  const result = await addDomain(getDb(), practitioner, value);
  if (!result.ok) {
    return {
      value,
      error: {
        "not-owner": ONLY_OWNERS,
        invalid: "Enter a domain such as example.com: the part of your email address after the @.",
        "already-listed": "That domain is already on your list.",
        "too-many": `You can list up to ${MAX_DOMAINS} domains. Remove one first.`,
      }[result.reason],
    };
  }
  await recordActivity(getDb(), practitioner, "domain_added", { text: result.domain });
  revalidatePath(PAGE);
  return { message: `${result.domain} is on your list. Next, add its DNS record.` };
}

const NOT_PROVED = {
  "not-owner": ONLY_OWNERS,
  "not-found": GONE,
  "no-record": "We didn't find the record yet. New DNS records can take a few minutes, sometimes a few hours, to appear. Check the name, then try again.",
  "wrong-record": "We found a record with that name, but its value is different. Copy the value again, then try once more.",
  "lookup-failed": "We couldn't reach the domain's DNS just now. Try again in a few minutes.",
  taken: "Another organization on this Talentz has already proved this domain. If it should be yours, ask whoever runs this Talentz.",
} as const;

export async function verifyDomainAction(_prev: DomainState, form: FormData): Promise<DomainState> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (isDemo()) return { error: DEMO_OFF };
  const id = String(form.get("id") ?? "");
  if (!isUuid(String(id))) return { error: GONE };
  const result = await verifyDomain(getDb(), practitioner, id);
  if (!result.ok) return { error: NOT_PROVED[result.reason] };
  if (!result.already) await recordActivity(getDb(), practitioner, "domain_verified", { text: result.domain });
  revalidatePath(PAGE);
  return { message: result.required ? `${result.domain} is proved. Company sign-in is required, so people there now have to use it too.` : `${result.domain} is proved.` };
}

export async function removeDomainAction(id: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return { error: ONLY_OWNERS };
  if (isDemo()) return { error: DEMO_OFF };
  if (!isUuid(String(id))) return { error: GONE };
  const domain = await removeDomain(getDb(), practitioner, id);
  if (!domain) return { error: GONE };
  await recordActivity(getDb(), practitioner, "domain_removed", { text: domain });
  revalidatePath(PAGE);
  return {};
}
