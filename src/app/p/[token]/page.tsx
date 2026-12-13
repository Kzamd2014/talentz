import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand";
import { CenteredCard } from "@/components/centered-card";
import { PrivacyNotice } from "@/components/privacy-notice";
import { getDb } from "@/db";
import { getPersonPlan, lookUpPlanLink } from "@/lib/data/plan-page";
import { ACTION_KIND_LABELS } from "@/lib/dev-plans/validate";
import { planNotice } from "@/lib/privacy/notice";
import { AcceptNotice, ActionDone, FocusPlanTitle, PersonNoteForm, SelfLevelForm, SharingToggle } from "./plan-page-forms";

export const metadata: Metadata = {
  title: "Your development plan · Talentz",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const when = (d: Date) => d.toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const AUTHOR = { person: "You wrote", practitioner: "From the people team", manager: "Your manager wrote" } as const;

/** The page a person reaches from the private link to their own plan. No sign-in. */
export default function PersonPlanPage({ params }: PageProps<"/p/[token]">) {
  return (
    <Suspense fallback={<CenteredCard title="Loading…" />}>
      <PersonPlan params={params} />
    </Suspense>
  );
}

async function PersonPlan({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await connection();
  const db = getDb();
  const link = await lookUpPlanLink(db, token);
  if (link.state === "invalid") {
    return (
      <CenteredCard
        title="This link doesn't work"
        description="It may be an old link, or the plan may have been closed. Ask the person who sent it for a new one."
      />
    );
  }
  const notice = planNotice(link.orgName, link.privacy, { planMonths: link.planMonths });

  if (!link.noticeAcceptedAt) {
    return (
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 px-4 py-8 sm:py-12">
        <Wordmark />
        <header className="space-y-2">
          <h1 className="text-3xl font-semibold">Before you open your plan</h1>
          <p className="text-muted-foreground">
            {link.orgName} has started a development plan with you, {link.personName}. Please read how it is kept.
          </p>
        </header>
        <div className="space-y-4 rounded-xl border bg-card p-5 leading-relaxed" data-testid="plan-notice">
          {notice.map((s, i) => (
            <section key={s.heading} className="space-y-1" aria-labelledby={`notice-${i}`}>
              <h2 id={`notice-${i}`} className="font-semibold">
                {s.heading}
              </h2>
              {s.paragraphs.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </section>
          ))}
          {link.privacy.policyUrl ? (
            <p>
              <a
                href={link.privacy.policyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Read the full privacy policy (opens in a new tab)
              </a>
            </p>
          ) : null}
        </div>
        <AcceptNotice token={token} />
      </main>
    );
  }

  const plan = await getPersonPlan(db, token);
  if (!plan) return <CenteredCard title="This link doesn't work" description="Ask the person who sent it for a new one." />;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-8 px-4 py-8 sm:py-12">
      <Wordmark />
      <header className="space-y-2">
        <h1 id="plan-title" tabIndex={-1} className="text-3xl font-semibold outline-none">
          {plan.title}
        </h1>
        <FocusPlanTitle token={token} />
        <p className="text-muted-foreground">
          {plan.personName}, {plan.orgName}
          {plan.reviewOn ? `. Review on ${day(plan.reviewOn)}` : ""}.
        </p>
        <PrivacyNotice sections={notice} policyUrl={plan.privacy.policyUrl} />
      </header>

      <section aria-labelledby="goals-heading" className="space-y-4">
        <h2 id="goals-heading" className="text-2xl font-semibold">
          Your goals
        </h2>
        {plan.goals.length === 0 ? <p className="text-muted-foreground">No goals have been added yet.</p> : null}
        {plan.goals.length ? (
          <p id="scale-hint" className="max-w-2xl text-sm text-muted-foreground">
            Levels go from 1 to 5: 1 means you&apos;re just starting, 5 means you could teach others.
          </p>
        ) : null}
        <ol className="space-y-4 empty:hidden">
          {plan.goals.map((g) => (
            <li key={g.id} className="space-y-4 rounded-xl border bg-card p-5 shadow-sm" data-testid="person-goal">
              <div className="space-y-1">
                <h3 className="text-lg font-semibold">{g.competency}</h3>
                <p className="text-sm">
                  Where you are now, as set with {plan.orgName}: {g.currentLevel} of 5. Aiming for: {g.targetLevel} of 5.
                </p>
                {g.why ? <p className="text-sm whitespace-pre-line text-muted-foreground">{g.why}</p> : null}
              </div>
              <SelfLevelForm token={token} goalId={g.id} competency={g.competency} value={g.selfLevel} />
              {g.actions.length ? (
                <div className="space-y-2">
                  <h4 className="font-medium">Actions</h4>
                  <ul className="space-y-2">
                    {g.actions.map((a) => (
                      <li key={a.id} className="rounded-lg border p-3" data-testid="person-action">
                        <ActionDone token={token} actionId={a.id} text={a.text} done={a.status === "done"} />
                        <p className="mt-1 pl-7 text-xs text-muted-foreground">
                          {ACTION_KIND_LABELS[a.kind]}
                          {a.dueOn ? ` · Due ${day(a.dueOn)}` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="notes-heading" className="space-y-4">
        <h2 id="notes-heading" className="text-2xl font-semibold">
          Check-in notes
        </h2>
        {plan.notes.length ? (
          <ul className="space-y-3" data-testid="person-notes">
            {plan.notes.map((n) => (
              <li key={n.id} className="space-y-1 rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">
                  {AUTHOR[n.author]} on {when(n.createdAt)}
                </p>
                <p className="text-sm whitespace-pre-line">{n.text}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No notes yet.</p>
        )}
        <PersonNoteForm token={token} />
      </section>

      <section aria-labelledby="sharing-heading" className="space-y-3">
        <h2 id="sharing-heading" className="text-2xl font-semibold">
          Sharing with your manager
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {link.hasManager
            ? "Your manager sees this plan only if you turn this on. You can turn it off at any time, and they lose access straight away."
            : "Your team has no manager in Talentz yet. If one is added, they see this plan only if you turn this on."}
        </p>
        <SharingToggle token={token} on={plan.sharedWithManager} />
      </section>
    </main>
  );
}
