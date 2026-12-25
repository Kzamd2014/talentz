import type { Metadata } from "next";
import { ScrollTable } from "@/components/scroll-table";
import { listFairnessFields } from "@/lib/data/fairness-fields";
import { FairnessFieldsForm } from "./fairness-fields-form";
import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAiSettingsView } from "@/lib/data/ai";
import { getPrivacySettings } from "@/lib/data/privacy";
import { getRetentionSettings } from "@/lib/data/retention";
import { ACTIVITY_LIMIT, ACTIVITY_WORDS, listActivity } from "@/lib/data/activity";
import { COLLEAGUE_INVITE_DAYS, listColleagues } from "@/lib/data/colleagues";
import { isDemo, isDemoEmail } from "@/lib/demo";
import { AiSettingsForm } from "./ai-settings-form";
import { ChannelSettingsForm } from "./channel-settings-form";
import { getChannelSettings } from "@/lib/data/channels";
import { LocalTime } from "./local-time";
import { PrivacySettingsForm } from "./privacy-settings-form";
import { RetentionForm } from "./retention-form";
import { PseudonymousForm } from "./pseudonymous-form";
import { TalentSettingsForm } from "./talent-settings-form";
import { getTalentSettings } from "@/lib/data/talent-settings";
import { isPseudonymous } from "@/lib/data/pseudonyms";
import { API_RATE_LIMIT, listApiKeys } from "@/lib/data/api-keys";
import { CreateApiKeyForm, RevokeApiKeyButton } from "./api-keys";
import { PlanLive } from "@/app/dashboard/plans/plan-forms";
import {
  ColleagueChanges,
  COLLEAGUES_HEADING_ID,
  InviteColleagueForm,
  MemberButton,
} from "./colleagues";

export const metadata: Metadata = { title: "Settings · Talentz" };

/** The sections in the order they show, with the heading each link goes to. */
const SECTIONS = [
  { id: "colleagues-heading", label: "Colleagues", Section: Colleagues },
  { id: "company-sign-in-heading", label: "Company sign-in", Section: CompanySignIn },
  { id: "connections-heading", label: "Staff directory", Section: Connections },
  { id: "privacy-heading", label: "Privacy notice", Section: Privacy },
  { id: "pseudonymous-heading", label: "Pseudonymous mode", Section: Pseudonymous },
  { id: "retention-heading", label: "How long data is kept", Section: Retention },
  { id: "talent-heading", label: "Talent reviews and succession", Section: Talent },
  { id: "fairness-heading", label: "Fairness fields", Section: Fairness },
  { id: "channels-heading", label: "Slack or Teams reminders", Section: Channels },
  { id: "ai-heading", label: "AI features", Section: AiSettings },
  { id: "api-heading", label: "API keys", Section: ApiKeys },
  { id: "activity-heading", label: "Activity", Section: Activity },
];

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold">Settings</h1>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,42rem)_minmax(0,1fr)]">
        <nav
          aria-labelledby="on-this-page"
          className="max-w-2xl rounded-xl border bg-card p-4 text-sm xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:overflow-y-auto xl:col-start-2 xl:row-start-1 xl:max-w-xs print:hidden"
        >
          <p id="on-this-page" className="font-semibold">
            On this page
          </p>
          <ul className="mt-2 gap-x-4 sm:columns-2 xl:columns-1">
            {SECTIONS.map(({ id, label }) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="inline-block py-1 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 space-y-6 xl:col-start-1 xl:row-start-1 [&_h2]:scroll-mt-8">
          <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
            {SECTIONS.map(({ id, Section }) => (
              <Section key={id} />
            ))}
          </Suspense>
        </div>
      </div>
    </div>
  );
}

async function Privacy() {
  const practitioner = await requirePractitioner();
  const settings = await getPrivacySettings(getDb(), practitioner.orgId);
  return (
    <section aria-labelledby="privacy-heading" className="max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm">
      <div className="space-y-2">
        <h2 id="privacy-heading" className="text-xl font-semibold">
          Privacy notice
        </h2>
        <p className="text-sm text-muted-foreground">
          Every survey opens with a short privacy notice: what is collected, that answers are anonymous, and that
          nothing is shown for fewer than 5 people. You can add who to contact and a link to your own policy.
        </p>
      </div>
      {practitioner.role === "owner" ? (
        <PrivacySettingsForm settings={settings} />
      ) : (
        <div className="space-y-1 text-sm" data-testid="privacy-readonly">
          <dl className="space-y-1">
            <div>
              <dt className="inline font-medium">Contact: </dt>
              <dd className="inline">{settings.contact ?? "not set"}</dd>
            </div>
            <div>
              <dt className="inline font-medium">Policy link: </dt>
              <dd className="inline break-all">{settings.policyUrl ?? "not set"}</dd>
            </div>
          </dl>
          <p className="text-muted-foreground">Only an owner can change these.</p>
        </div>
      )}
    </section>
  );
}

async function Retention() {
  const practitioner = await requirePractitioner();
  const settings = (await getRetentionSettings(getDb(), practitioner.orgId))!;
  return (
    <section aria-labelledby="retention-heading" className="max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm">
      <div className="space-y-2">
        <h2 id="retention-heading" className="text-xl font-semibold">
          How long data is kept
        </h2>
        <p className="text-sm text-muted-foreground">
          A daily cleanup deletes personal data once it is no longer needed. Results always stay. Saved answers that were
          never sent are deleted as soon as a survey closes.
        </p>
      </div>
      {isDemo() ? (
        <p className="text-sm" data-testid="demo-retention">
          The demo deletes everything after a day, so these settings are fixed here.
        </p>
      ) : practitioner.role === "owner" ? (
        <RetentionForm settings={settings} />
      ) : (
        <div className="space-y-1 text-sm" data-testid="retention-readonly">
          <ul className="list-disc space-y-1 pl-5">
            <li>Survey email addresses and links: {settings.inviteDays} days after a survey closes</li>
            <li>Word-for-word comments: {settings.commentMonths} months after a survey closes</li>
            <li>Closed development plans: {settings.planMonths} months after closing</li>
            <li>Closed talent reviews: {settings.reviewMonths} months after closing</li>
          </ul>
          <p className="text-muted-foreground">Only an owner can change these.</p>
        </div>
      )}
    </section>
  );
}

async function Talent() {
  const practitioner = await requirePractitioner();
  const settings = (await getTalentSettings(getDb(), practitioner.orgId))!;
  return (
    <section aria-labelledby="talent-heading" className="max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm">
      <div className="space-y-2">
        <h2 id="talent-heading" className="text-xl font-semibold">
          Talent reviews and succession
        </h2>
        <p className="text-sm text-muted-foreground">
          Succession plans are kept until you change them or remove the person; there is no separate history to keep. Closed talent reviews
          are deleted on the schedule above.
        </p>
      </div>
      {practitioner.role === "owner" ? (
        <TalentSettingsForm settings={settings} />
      ) : (
        <div className="space-y-1 text-sm" data-testid="talent-settings-readonly">
          <ul className="list-disc space-y-1 pl-5">
            <li>Managers can propose placements: {settings.managersCanPropose ? "yes" : "no"}</li>
            <li>People see their own placement on their plan page: {settings.sharePlacementWithPerson ? "yes" : "no"}</li>
          </ul>
          <p className="text-muted-foreground">Only an owner can change these.</p>
        </div>
      )}
    </section>
  );
}

async function Pseudonymous() {
  const practitioner = await requirePractitioner();
  const on = await isPseudonymous(getDb(), practitioner.orgId);
  return (
    <section aria-labelledby="pseudonymous-heading" className="max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm">
      <div className="space-y-2">
        <h2 id="pseudonymous-heading" className="text-xl font-semibold">
          Pseudonymous mode
        </h2>
        <p className="text-sm text-muted-foreground">
          Shows a code such as P-4821 in place of each person&apos;s name and email on the people list, development
          plans and reminder emails, and S-3307 in place of each name on stakeholder maps and change reports. Everyone
          signed in sees the codes, owners included. An owner can reveal one name at a time, and each reveal is noted
          in the activity record by its code. While it is on, only an owner can change a name or email, or make a link
          to a person&apos;s own plan page. Codes cover the name and email fields only: write notes, plan text and
          stakeholder roles without names. Survey invitations still list the emails they were sent to. Survey answers
          are anonymous either way.
        </p>
      </div>
      {practitioner.role === "owner" ? (
        <PseudonymousForm on={on} />
      ) : (
        <p className="text-sm" data-testid="pseudonymous-readonly">
          Pseudonymous mode is {on ? "on" : "off"}. Only an owner can change it.
        </p>
      )}
    </section>
  );
}

async function Fairness() {
  const practitioner = await requirePractitioner();
  const fields = await listFairnessFields(getDb(), practitioner.orgId);
  return (
    <section aria-labelledby="fairness-heading" className="max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm">
      <div className="space-y-2">
        <h2 id="fairness-heading" tabIndex={-1} className="text-xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          Fairness fields (optional)
        </h2>
        <p className="text-sm text-muted-foreground">
          The fairness check compares talent reviews, succession and 360s across teams, levels and locations. Fairness fields let you add
          up to three groups of your own to compare too, such as gender or an age band.
        </p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Off until you add one.</li>
          <li>Managers never see them. They are not in the API and never sent to an AI service.</li>
          <li>Each person can see on their plan page that these fields exist, and gets their own values in their data download.</li>
          <li>Removing a field deletes every value in it.</li>
        </ul>
      </div>
      {practitioner.role === "owner" ? (
        <FairnessFieldsForm fields={fields} />
      ) : (
        <p className="text-sm" data-testid="fairness-fields-readonly">
          {fields.length ? `Fields: ${fields.map((f) => f.name).join(", ")}.` : "No fairness fields."} Only an owner can change them.
        </p>
      )}
    </section>
  );
}

async function Connections() {
  const practitioner = await requirePractitioner();
  return (
    <section aria-labelledby="connections-heading" className="max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm">
      <div className="space-y-2">
        <h2 id="connections-heading" className="text-xl font-semibold">
          Staff directory (optional)
        </h2>
        <p className="text-sm text-muted-foreground">
          Connect Microsoft 365 or Google Workspace, read-only, to keep your people list current.
        </p>
      </div>
      {practitioner.role === "owner" ? (
        <p className="text-sm">
          <Link
            href="/dashboard/settings/connections"
            className="font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Open connections
          </Link>
        </p>
      ) : (
        <p className="text-sm">Only an owner can connect it.</p>
      )}
    </section>
  );
}

async function CompanySignIn() {
  const practitioner = await requirePractitioner();
  return (
    <section aria-labelledby="company-sign-in-heading" className="max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm">
      <div className="space-y-2">
        <h2 id="company-sign-in-heading" className="text-xl font-semibold">
          Company sign-in (optional)
        </h2>
        <p className="text-sm text-muted-foreground">
          Let colleagues sign in with your organization&apos;s own service, such as Okta or Microsoft Entra ID.
        </p>
      </div>
      {practitioner.role === "owner" ? (
        <p className="text-sm">
          <Link
            href="/dashboard/settings/sign-in"
            className="font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Open company sign-in
          </Link>
        </p>
      ) : (
        <p className="text-sm">Only an owner can set it up.</p>
      )}
    </section>
  );
}

async function Channels() {
  const practitioner = await requirePractitioner();
  const view = (await getChannelSettings(getDb(), practitioner.orgId))!;
  const on = view.kind ? (view.kind === "slack" ? "Slack" : "Microsoft Teams") : null;
  return (
    <section aria-labelledby="channels-heading" className="max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm">
      <div className="space-y-2">
        <h2 id="channels-heading" className="text-xl font-semibold">
          Slack or Teams reminders (optional)
        </h2>
        <p className="text-sm text-muted-foreground">
          Post survey reminders in a team channel, and notices for practitioners in your own. Messages say what is open
          and until when. They never include a link, an access code, a name or any result: people use the link in their
          email or the code on their card. Email reminders work as before either way.
        </p>
      </div>
      {isDemo() ? (
        <p className="text-sm" data-testid="demo-channels-off">
          Slack and Teams messages are turned off in the demo.
        </p>
      ) : practitioner.role !== "owner" ? (
        <p className="text-sm" data-testid="member-channels-note">
          {on
            ? `Posting to ${on}: ${[view.team ? "team channel" : "", view.practitioners ? "practitioners' channel" : ""].filter(Boolean).join(" and ") || "no channel"} set up.`
            : "Slack and Teams messages are off."}{" "}
          Only an owner can change these settings.
        </p>
      ) : (
        <ChannelSettingsForm view={view} />
      )}
    </section>
  );
}

async function AiSettings() {
  const practitioner = await requirePractitioner();
  const view = await getAiSettingsView(getDb(), practitioner.orgId);
  return (
    <section
      aria-labelledby="ai-heading"
      className="max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm"
    >
      <div className="space-y-2">
        <h2 id="ai-heading" className="text-xl font-semibold">
          AI features (optional)
        </h2>
        <p className="text-sm text-muted-foreground">
          Talentz works fully without AI. If you add your organization&apos;s
          own API key, it can also write comment themes with short summaries and
          draft an action plan for you to edit. Names, email addresses and phone
          numbers are removed from comments before they are sent, and nothing is
          sent until at least 5 people have answered. Group breakdowns are never
          sent.
        </p>
      </div>
      {isDemo() ? (
        <p className="text-sm" data-testid="demo-ai-off">
          AI settings are turned off in the demo. On your own Talentz install,
          you can add your organization&apos;s key here.
        </p>
      ) : practitioner.role !== "owner" ? (
        <p className="text-sm" data-testid="member-ai-note">
          AI is {view.provider ? "on" : "off"} for your organization. Only an
          owner can change these settings.
        </p>
      ) : (
        <AiSettingsForm view={view} />
      )}
    </section>
  );
}

const ROLE_LABEL = { owner: "Owner", practitioner: "Practitioner", manager: "Manager" } as const;

const dateText = (d: Date) =>
  d.toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });

async function Colleagues() {
  const practitioner = await requirePractitioner();
  const owner = practitioner.role === "owner";
  const { members, invites } = await listColleagues(
    getDb(),
    practitioner.orgId,
  );
  return (
    <section
      aria-labelledby={COLLEAGUES_HEADING_ID}
      className="max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm"
    >
      <ColleagueChanges>
        <div className="space-y-2">
          <h2
            id={COLLEAGUES_HEADING_ID}
            tabIndex={-1}
            className="text-xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Colleagues
          </h2>
          <p className="text-sm text-muted-foreground">
            Owners and practitioners see and work on the same assessments and
            reports. Owners can also invite and remove colleagues and change AI
            settings. Managers only see results for their own teams, never
            individual comments or who answered.
          </p>
        </div>
        <ul className="divide-y rounded-lg border" data-testid="colleague-list">
          {members.map((m) => (
            <li
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <span className="min-w-0 break-all text-sm">
                {isDemoEmail(m.email) ? "Demo visitor" : m.email}
                {m.id === practitioner.userId ? (
                  <span className="text-muted-foreground"> (you)</span>
                ) : null}
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium">
                  {ROLE_LABEL[m.role]}
                </span>
                {owner && !isDemo() && m.id !== practitioner.userId ? (
                  <>
                    {m.role === "practitioner" ? (
                      <MemberButton
                        label="Make owner"
                        action="make-owner"
                        id={m.id}
                        email={m.email}
                      />
                    ) : null}
                    <MemberButton
                      label="Remove"
                      action="remove"
                      id={m.id}
                      email={m.email}
                    />
                  </>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        {invites.length ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Invites waiting</h3>
            <ul
              className="divide-y rounded-lg border"
              data-testid="colleague-invites"
            >
              {invites.map((i) => (
                <li
                  key={i.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <span className="min-w-0 break-all text-sm">
                    {i.email}{" "}
                    <span className="text-muted-foreground">
                      · {ROLE_LABEL[i.role]} · link works until {dateText(i.expiresAt)}
                    </span>
                  </span>
                  {owner && !isDemo() ? (
                    <MemberButton
                      label="Withdraw invite"
                      action="cancel"
                      id={i.id}
                      email={i.email}
                      variant="ghost"
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {isDemo() ? (
          <p className="text-sm" data-testid="demo-colleagues-off">
            Inviting colleagues and managers is turned off in the demo. On your
            own Talentz install, owners can invite them here.
          </p>
        ) : owner ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Invite a colleague</h3>
            <p
              id="colleague-email-hint"
              className="text-sm text-muted-foreground"
            >
              We&apos;ll email them a link that works once and expires in{" "}
              {COLLEAGUE_INVITE_DAYS} days. Someone who already uses Talentz
              with another organization can&apos;t join.
            </p>
            <InviteColleagueForm />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Only an owner can invite or remove colleagues.
          </p>
        )}
      </ColleagueChanges>
    </section>
  );
}

async function ApiKeys() {
  const practitioner = await requirePractitioner();
  const owner = practitioner.role === "owner";
  const keys = owner && !isDemo() ? await listApiKeys(getDb(), practitioner.orgId) : [];
  return (
    <section aria-labelledby="api-heading" className="max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm">
      <div className="space-y-2">
        <h2 id="api-heading" tabIndex={-1} className="text-xl font-semibold focus-visible:outline-2 focus-visible:outline-ring">
          API keys
        </h2>
        <PlanLive />
        <p className="text-sm text-muted-foreground">
          Let your own systems read and update Talentz: people and teams, surveys and their results. Results come exactly as
          a share link shows them: only once a survey has closed, never for fewer than 5 people, and themes instead of
          comments. The API never returns survey emails, answers or who answered. Each key can make {API_RATE_LIMIT} calls
          a minute, and every call is in the activity record. See docs/api.md in the Talentz repository.
        </p>
      </div>
      {isDemo() ? (
        <p className="text-sm" data-testid="demo-api-off">
          The API is turned off in the demo. On your own Talentz install, owners can create keys here.
        </p>
      ) : !owner ? (
        <p className="text-sm" data-testid="api-readonly">
          Only an owner can create or revoke API keys.
        </p>
      ) : (
        <>
          {keys.length ? (
            <ul className="divide-y rounded-lg border" data-testid="api-key-list">
              {keys.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium">{k.name}</span>{" "}
                    <span className="text-muted-foreground">
                      · <code>{k.prefix}…</code> · {k.scope === "read" ? "read only" : "read and write"} · created{" "}
                      {dateText(k.createdAt)}
                      {k.lastUsedAt ? ` · last used ${dateText(k.lastUsedAt)}` : " · not used yet"}
                      {k.revokedAt ? ` · revoked ${dateText(k.revokedAt)}` : ""}
                    </span>
                  </span>
                  {k.revokedAt ? null : <RevokeApiKeyButton id={k.id} name={k.name} />}
                </li>
              ))}
            </ul>
          ) : null}
          <CreateApiKeyForm />
        </>
      )}
    </section>
  );
}

async function Activity() {
  const practitioner = await requirePractitioner();
  const entries = await listActivity(getDb(), practitioner.orgId);
  return (
    <section aria-labelledby="activity-heading" className="max-w-2xl space-y-4 rounded-xl border bg-card p-6 shadow-sm">
      <div className="space-y-2">
        <h2 id="activity-heading" className="text-xl font-semibold">
          Activity
        </h2>
        <p className="text-sm text-muted-foreground">
          The last {ACTIVITY_LIMIT} things colleagues did here, newest first. It never records anything about the people
          who answer surveys.
        </p>
        {practitioner.role === "owner" ? (
          <p className="text-sm">
            <Link
              href="/dashboard/settings/activity"
              className="font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Open the full activity log
            </Link>
          </p>
        ) : null}
      </div>
      {entries.length === 0 ? (
        <p className="text-sm">Nothing yet.</p>
      ) : (
        <ScrollTable label="Table of recent activity">
          <table className="w-full text-left text-sm" data-testid="activity-table">
            <caption className="sr-only">Recent activity</caption>
            <thead>
              <tr className="border-b text-muted-foreground">
                <th scope="col" className="py-2 pr-4 font-medium">
                  Who
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  What
                </th>
                <th scope="col" className="py-2 font-medium">
                  When
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className="border-b last:border-0">
                  <td className="min-w-52 py-2 pr-4 align-top wrap-anywhere">{e.who === practitioner.email ? "You" : e.who}</td>
                  <td className="py-2 pr-4 align-top">
                    {ACTIVITY_WORDS[e.action]}
                    {e.subject ? <span className="font-medium"> {e.subject}</span> : null}
                  </td>
                  <td className="py-2 align-top whitespace-nowrap">
                    <LocalTime iso={e.at.toISOString()} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      )}
    </section>
  );
}
