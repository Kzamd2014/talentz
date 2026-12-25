import type { Metadata } from "next";
import { Suspense } from "react";
import { PlanLive } from "@/app/dashboard/plans/plan-forms";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { type DomainView, listDomains, MAX_DOMAINS, MISSING_DAYS } from "@/lib/data/domains";
import { companyCoverage, type Coverage } from "@/lib/data/company-required";
import { type CompanySignInView, getCompanySignIn } from "@/lib/data/company-sign-in";
import { isDemo } from "@/lib/demo";
import { LocalTime } from "../local-time";
import { returnUrl } from "@/lib/sso/attempt";
import { trialMessage } from "@/lib/sso/messages";
import { FocusOnMount } from "@/components/focus-on-mount";
import { RemoveServiceButton, RequireButton, ServiceForm, SwitchButton, TrialButton, UnlinkButton } from "./service-forms";
import { AddDomainForm, DOMAINS_HEADING_ID, RemoveDomainButton, VerifyDomainForm } from "./domain-forms";

export const metadata: Metadata = { title: "Company sign-in · Talentz" };

const cardClass = "max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm";

export default function CompanySignInPage({ searchParams }: PageProps<"/dashboard/settings/sign-in">) {
  return (
    <div className="space-y-6">
      <BackLink href="/dashboard/settings">Settings</BackLink>
      <h1 id="company-sign-in-heading" tabIndex={-1} className="text-3xl font-semibold outline-none">
        Company sign-in
      </h1>
      <PlanLive />
      <Suspense fallback={<PageSkeleton />}>
        <CompanySignIn searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function CompanySignIn({ searchParams }: { searchParams: PageProps<"/dashboard/settings/sign-in">["searchParams"] }) {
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
  const raw = (await searchParams).trial;
  const trial = trialMessage(typeof raw === "string" ? raw : undefined);
  const [domains, service, coverage] = await Promise.all([
    listDomains(getDb(), practitioner.orgId),
    getCompanySignIn(getDb(), practitioner.orgId),
    companyCoverage(getDb(), practitioner.orgId),
  ]);
  // A good result is only true while those settings are still there and tried.
  const shown = trial?.ok && !service?.testedAt ? undefined : trial;
  const proved = domains.some((d) => d.verifiedAt);
  return (
    <>
      <p className="max-w-2xl text-sm" data-testid="company-sign-in-preview">
        <span className="rounded-md border px-1.5 py-0.5 text-xs font-medium">Preview</span> New, and so far tried only with a
        stand-in service, not with a real Okta or Microsoft Entra ID.
      </p>
      <p className="max-w-2xl text-sm text-muted-foreground">
        Let colleagues sign in with your organization&apos;s own service, such as Okta or Microsoft Entra ID, instead of an
        email link. It only opens accounts that are already in your Talentz, or that you have invited. Email links keep
        working too, unless you require company sign-in.
      </p>
      {shown ? <FocusOnMount id="company-sign-in-heading" /> : null}
      {shown ? (
        <p
          role={shown.ok ? "status" : "alert"}
          className={`max-w-2xl rounded-lg border px-4 py-3 text-sm ${shown.ok ? "bg-secondary" : "border-destructive/40 bg-card"}`}
          data-testid="trial-result"
        >
          {shown.text}
        </p>
      ) : null}
      <Domains domains={domains} />
      <ServiceSection service={service} address={returnUrl(practitioner.orgId)} proved={proved} />
      {service ? <SwitchSection service={service} proved={proved} /> : null}
      {service?.enabled && proved ? <RequireSection required={service.required} coverage={coverage} /> : null}
    </>
  );
}

const STEPS = "list-disc space-y-1 pl-5 text-sm";

function ServiceSection({ service, address, proved }: { service: CompanySignInView | null; address: string; proved: boolean }) {
  return (
    <section aria-labelledby="service-heading" className={cardClass}>
      <div className="space-y-2">
        <h2 id="service-heading" tabIndex={-1} className="text-xl font-semibold outline-none">
          Your sign-in service
        </h2>
        <p className="text-sm text-muted-foreground">
          Your IT team adds Talentz as a web app that uses OpenID Connect, and gives it the return address below.
        </p>
      </div>
      <dl className="space-y-2 text-sm">
        <Field name="Return address (redirect URI)" value={address} />
      </dl>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          Where to find the settings
        </summary>
        <ul className={`${STEPS} mt-2`}>
          <li>
            <span className="font-medium">Okta:</span> create an app integration with OIDC and Web Application. The address is your
            Okta address, such as https://example.okta.com.
          </li>
          <li>
            <span className="font-medium">Microsoft Entra ID:</span> register an app for your organization only, and add the optional
            claims email, acct and xms_edov to its ID token. The last two let Talentz refuse guests and unconfirmed addresses. The address is https://login.microsoftonline.com/ followed by your directory (tenant) ID
            and /v2.0.
          </li>
          <li>
            <span className="font-medium">Others:</span> any service that offers OpenID Connect with a client secret. Its address is
            often called the issuer.
          </li>
        </ul>
      </details>
      <ServiceForm issuer={service?.issuer ?? ""} clientId={service?.clientId ?? ""} saved={Boolean(service)} on={Boolean(service?.enabled)} />
      {service ? (
        <>
          <h3 className="font-medium">Try it</h3>
          <p className="text-sm">
            {!proved
              ? "Prove an email domain above first."
              : service.testedAt
                ? "These settings have been tried and work."
                : "Sign in once with your own work account to check the settings. This changes nothing for anyone else."}
          </p>
          {proved ? <TrialButton again={Boolean(service.testedAt)} /> : null}
          <RemoveServiceButton />
        </>
      ) : null}
    </section>
  );
}

function SwitchSection({ service, proved }: { service: CompanySignInView; proved: boolean }) {
  return (
    <section aria-labelledby="switch-heading" className={cardClass}>
      <h2 id="switch-heading" tabIndex={-1} className="text-xl font-semibold outline-none">
        Turn it on
      </h2>
      <p className="text-sm" data-testid="company-sign-in-state">
        {service.enabled
          ? proved
            ? "Company sign-in is on. Colleagues choose “Use company sign-in” on the sign-in page and enter their work email."
            : "Company sign-in is on, but it doesn't work until an email domain is proved again."
          : service.testedAt && proved
            ? "Company sign-in is off."
            : "Company sign-in is off. Prove a domain and try the settings first."}
      </p>
      {service.enabled || (service.testedAt && proved) ? <SwitchButton on={service.enabled} /> : null}
      <p className="text-sm text-muted-foreground">
        A company sign-in lasts 24 hours, then Talentz asks your service again. When someone leaves, close their account there and
        remove them in Settings, Colleagues.
      </p>
      {service.linked ? (
        <div className="space-y-2">
          <p className="text-sm">
            {service.linked === 1 ? "1 person is" : `${service.linked.toLocaleString("en")} people are`} linked to an account at your
            service. If accounts were made afresh there, reset the links so people are matched by email address again.
          </p>
          <UnlinkButton />
        </div>
      ) : null}
    </section>
  );
}

const people = (n: number) => (n === 1 ? "1 person" : `${n.toLocaleString("en")} people`);
const SHOWN = 20;

function RequireSection({ required, coverage: { covered, unused, outside, owners } }: { required: boolean; coverage: Coverage }) {
  return (
    <section aria-labelledby="require-heading" className={cardClass}>
      <h2 id="require-heading" tabIndex={-1} className="text-xl font-semibold outline-none">
        Require it
      </h2>
      <p className="text-sm" data-testid="company-required-state">
        {required
          ? "Company sign-in is required. People at your proved domains, other than owners, can't use an email link, Google or Microsoft."
          : "Company sign-in is optional. People can still use an email link."}
      </p>
      <ul className={STEPS} data-testid="company-coverage">
        <li>
          {covered
            ? `${required ? "It applies to" : "It would apply to"} ${people(covered)}, managers included.`
            : "Nobody but owners has an address at your proved domains yet. It applies to people who join later."}
          {unused ? ` ${covered === 1 ? "They haven't" : unused === covered ? "None of them has" : `${unused.toLocaleString("en")} of them ${unused === 1 ? "hasn't" : "haven't"}`} used company sign-in yet, so check that your service lets them in.` : ""}{" "}
          If you prove another domain, it applies there too.
        </li>
        <li>Owners can always use an email link, so you can get back in if your service has a problem.</li>
        {owners === 1 ? <li>You are the only owner. Give a colleague owner rights in Settings, Colleagues, so your organization has a second way back in.</li> : null}
        {outside.length ? (
          <li>
            {people(outside.length)} at other domains {outside.length === 1 ? "keeps" : "keep"} using email links:{" "}
            <span className="wrap-anywhere">
              {outside.slice(0, SHOWN).join(", ")}
              {outside.length > SHOWN ? `, and ${(outside.length - SHOWN).toLocaleString("en")} more` : ""}
            </span>
            .
          </li>
        ) : null}
      </ul>
      <RequireButton required={required} covered={covered} />
    </section>
  );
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
