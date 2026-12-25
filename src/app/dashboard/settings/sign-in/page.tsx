import type { Metadata } from "next";
import { Suspense } from "react";
import { PlanLive } from "@/app/dashboard/plans/plan-forms";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { type DomainView, listDomains, MAX_DOMAINS, MISSING_DAYS } from "@/lib/data/domains";
import { isDemo } from "@/lib/demo";
import { LocalTime } from "../local-time";
import { AddDomainForm, DOMAINS_HEADING_ID, RemoveDomainButton, VerifyDomainForm } from "./domain-forms";

export const metadata: Metadata = { title: "Company sign-in · Talentz" };

const cardClass = "max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm";

export default function CompanySignInPage() {
  return (
    <div className="space-y-6">
      <BackLink href="/dashboard/settings">Settings</BackLink>
      <h1 id="company-sign-in-heading" tabIndex={-1} className="text-3xl font-semibold outline-none">
        Company sign-in
      </h1>
      <PlanLive />
      <Suspense fallback={<PageSkeleton />}>
        <CompanySignIn />
      </Suspense>
    </div>
  );
}

async function CompanySignIn() {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") {
    return (
      <p className="max-w-2xl text-sm" data-testid="company-sign-in-readonly">
        Only an owner can set up company sign-in.
      </p>
    );
  }
  if (isDemo()) {
    return (
      <p className="max-w-2xl text-sm" data-testid="company-sign-in-demo">
        Company sign-in is turned off in the demo. On your own Talentz, an owner can let colleagues sign in with your
        organization&apos;s own service, such as Okta or Microsoft Entra ID.
      </p>
    );
  }
  const domains = await listDomains(getDb(), practitioner.orgId);
  return <Domains domains={domains} />;
}

function Domains({ domains }: { domains: DomainView[] }) {
  return (
    <section aria-labelledby={DOMAINS_HEADING_ID} className={cardClass}>
      <div className="space-y-2">
        <h2 id={DOMAINS_HEADING_ID} tabIndex={-1} className="text-xl font-semibold outline-none">
          Your email domains
        </h2>
        <p className="text-sm text-muted-foreground">
          Prove that an email domain is yours by adding a record to its DNS. Whoever manages your website or email can do
          this. It changes nothing about your website or email.
        </p>
      </div>
      {domains.length ? (
        <ul className="divide-y rounded-lg border" data-testid="domain-list">
          {domains.map((d) => (
            <li key={d.id} className="space-y-3 px-4 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="min-w-0 font-medium wrap-anywhere">{d.domain}</h3>
                <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium">{d.verifiedAt ? "Proved" : "Not proved yet"}</span>
              </div>
              {d.verifiedAt ? (
                d.missingSince ? (
                  <div className="space-y-2 text-sm" data-testid="domain-missing">
                    <p className="font-medium">
                      The DNS record has been gone since <LocalTime iso={d.missingSince.toISOString()} />. Put it back within{" "}
                      {MISSING_DAYS} days of then, or this domain stops counting as yours.
                    </p>
                    <Record domain={d} />
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Keep the DNS record in place. Talentz checks it once a day, and a domain whose record has been gone for{" "}
                    {MISSING_DAYS} days stops counting as yours.
                  </p>
                )
              ) : (
                <>
                  <p className="text-sm">Add this record where your domain&apos;s DNS is managed, then check it here:</p>
                  <Record domain={d} />
                  <p className="text-sm text-muted-foreground">
                    Some DNS services add your domain to the name for you. If yours does, enter only the part before{" "}
                    <span className="wrap-anywhere">.{d.domain}</span>.
                  </p>
                </>
              )}
              <VerifyDomainForm id={d.id} domain={d.domain} proved={Boolean(d.verifiedAt)} />
              <RemoveDomainButton id={d.id} domain={d.domain} proved={Boolean(d.verifiedAt)} />
            </li>
          ))}
        </ul>
      ) : null}
      <AddDomainForm full={domains.length < MAX_DOMAINS ? null : `You can list up to ${MAX_DOMAINS} domains.`} />
    </section>
  );
}

function Record({ domain }: { domain: DomainView }) {
  return (
    <dl className="space-y-2 text-sm">
      <Field name="Type" value="TXT" />
      <Field name="Name" value={domain.recordName} />
      <Field name="Value" value={domain.recordValue} />
    </dl>
  );
}

function Field({ name, value }: { name: string; value: string }) {
  return (
    <div>
      <dt className="font-medium">{name}</dt>
      <dd>
        <code className="rounded bg-secondary px-1.5 py-0.5 select-all wrap-anywhere">{value}</code>
      </dd>
    </div>
  );
}
