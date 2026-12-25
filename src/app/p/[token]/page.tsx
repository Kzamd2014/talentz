import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand";
import { AddToCalendar } from "@/components/calendar/add-to-calendar";
import { CenteredCard } from "@/components/centered-card";
import { levelsToGo } from "@/components/plans/goal-progress";
import { PrintPageButton } from "@/components/print-page-button";
import { PrivacyNotice } from "@/components/privacy-notice";
import { getDb } from "@/db";
import { getPersonPlan, lookUpPlanLink } from "@/lib/data/plan-page";
import { isoDay, isOverdue } from "@/lib/dev-plans/check-ins";
import { actionCounts, goalProgress } from "@/lib/dev-plans/progress";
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
  const notice = planNotice(link.orgName, link.privacy, { planMonths: link.planMonths, sharesPlacement: link.sharesPlacement, fairnessFields: link.fairnessFields });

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
  const today = isoDay(new Date());
  const progress = goalProgress(plan.goals, plan.checkIns, plan.startedOn);
  const latest = Object.fromEntries(progress.map((p) => [p.goalId, p.latest]));
  const counts = actionCounts(plan.goals, today);

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-8 px-4 py-8 sm:py-12 print:max-w-none print:space-y-4 print:p-0 print:text-sm">
      <Wordmark />
      <header className="space-y-2 print:space-y-1">
        <h1 id="plan-title" tabIndex={-1} className="text-3xl font-semibold outline-none">
          {plan.title}
        </h1>
        <FocusPlanTitle token={token} />
        <p className="text-muted-foreground">
          {plan.personName}, {plan.orgName}
          {plan.reviewOn ? `. Review on ${day(plan.reviewOn)}` : ""}.
        </p>
        <p className="text-muted-foreground" data-testid="person-next-check-in">
          {plan.nextCheckInOn ? `Your next check-in is on ${day(plan.nextCheckInOn)}. ` : ""}
          {counts.total ? `${counts.done} of ${counts.total} action${counts.total === 1 ? "" : "s"} done.` : ""}
        </p>
        <div className="flex flex-wrap gap-3 print:hidden">
          <PrintPageButton label="Print a summary" />
          {plan.nextCheckInOn && plan.nextCheckInOn >= today ? (
            <AddToCalendar href={`/calendar/check-in.ics?on=${plan.nextCheckInOn}`} label="Add check-in to calendar" mayChange />
          ) : null}
        </div>
        <div className="print:hidden">
          <PrivacyNotice sections={notice} policyUrl={plan.privacy.policyUrl} />
        </div>
      </header>

      {plan.talent ? (
        <section aria-labelledby="talent-heading" className="space-y-2 rounded-xl border bg-card p-5 shadow-sm print:hidden" data-testid="person-talent">
          <h2 id="talent-heading" className="text-xl font-semibold">
            Your latest talent review
          </h2>
          <p className="text-sm text-muted-foreground">
            {plan.orgName} shares where you were placed in its last talent review ({plan.talent.review}, {day(plan.talent.date)}). It describes
            where things stood then, not who you are. Talk it through with your manager or the people team.
          </p>
          <p className="font-medium">{plan.talent.box.name}</p>
          <p className="text-sm">
            Performance: {plan.talent.box.performance}. Growth potential: {plan.talent.box.potential}. {plan.talent.box.meaning}
          </p>
        </section>
      ) : null}

      <section aria-labelledby="goals-heading" className="space-y-4 print:space-y-2">
        <h2 id="goals-heading" className="text-2xl font-semibold print:text-lg">
          Your goals
        </h2>
        {plan.goals.length === 0 ? <p className="text-muted-foreground">No goals have been added yet.</p> : null}
        {plan.goals.length ? (
          <p id="scale-hint" className="max-w-2xl text-sm text-muted-foreground print:text-xs">
            Levels go from 1 to 5: 1 means you&apos;re just starting, 5 means you could teach others.
          </p>
        ) : null}
        <ol className="space-y-4 empty:hidden print:space-y-2">
          {plan.goals.map((g) => (
            <li key={g.id} className="print-keep space-y-4 rounded-xl border bg-card p-5 shadow-sm print:space-y-1 print:p-3" data-testid="person-goal">
              <div className="space-y-1">
                <h3 className="text-lg font-semibold print:text-base">{g.competency}</h3>
                <p className="text-sm">
                  Where you are now, as agreed with {plan.orgName}: {latest[g.id]} of 5. Aiming for: {g.targetLevel} of 5.
                </p>
                {g.selfLevel ? <p className="hidden text-sm print:block">Your own view: {g.selfLevel} of 5.</p> : null}
                {g.managerLevel ? (
                  <p className="text-sm" data-testid="person-goal-manager">
                    Your manager&apos;s view: {g.managerLevel} of 5.
                  </p>
                ) : null}
                {g.why ? <p className="text-sm whitespace-pre-line text-muted-foreground">{g.why}</p> : null}
              </div>
              <div className="print:hidden">
                <SelfLevelForm token={token} goalId={g.id} competency={g.competency} value={g.selfLevel} />
              </div>
              {g.actions.length ? (
                <div className="space-y-2 print:space-y-1">
                  <h4 className="font-medium">Actions</h4>
                  <ul className="space-y-2 print:space-y-0.5">
                    {g.actions.map((a) => (
                      <li key={a.id} className="rounded-lg border p-3 print:border-0 print:p-0" data-testid="person-action">
                        <ActionDone token={token} actionId={a.id} text={a.text} done={a.status === "done"} />
                        <p className="mt-1 pl-7 text-xs text-muted-foreground print:mt-0">
                          {ACTION_KIND_LABELS[a.kind]}
                          {a.dueOn ? ` · Due ${day(a.dueOn)}` : ""}
                          {isOverdue(a, today) ? <strong className="font-semibold text-destructive"> · Past its date</strong> : null}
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

      {plan.goals.length ? (
        <section aria-labelledby="progress-heading" className="print-keep space-y-3 print:space-y-1">
          <h2 id="progress-heading" className="text-2xl font-semibold print:text-lg">
            How it&apos;s going
          </h2>
          <table className="w-full text-left text-sm tabular-nums" data-testid="person-progress">
              <caption className="sr-only">Your level at the start, at your latest check-in, and your aim, for each goal</caption>
              <thead>
                <tr className="border-b">
                  <th scope="col" className="py-1.5 pr-3 font-medium">
                    Goal
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">
                    At the start
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">
                    Now
                  </th>
                  <th scope="col" className="py-1.5 pr-3 font-medium">
                    Aim
                  </th>
                  <th scope="col" className="py-1.5 font-medium">
                    To go
                  </th>
                </tr>
              </thead>
              <tbody>
                {progress.map((p) => (
                  <tr key={p.goalId} className="border-b last:border-0">
                    <th scope="row" className="py-1.5 pr-3 font-normal">
                      {p.competency}
                    </th>
                    <td className="py-1.5 pr-3">{p.start}</td>
                    <td className="py-1.5 pr-3">{p.latest}</td>
                    <td className="py-1.5 pr-3">{p.target}</td>
                    <td className="py-1.5">{levelsToGo(p.gap)}</td>
                  </tr>
                ))}
              </tbody>
          </table>
        </section>
      ) : null}

      <section aria-labelledby="check-ins-heading" className="space-y-4 print:space-y-1">
        <h2 id="check-ins-heading" className="text-2xl font-semibold print:text-lg">
          Check-ins
        </h2>
        {plan.checkIns.length ? (
          <ol className="space-y-3 print:space-y-1" data-testid="person-check-ins">
            {[...plan.checkIns].reverse().map((c, n) => (
              <li key={c.id} className={`space-y-1 rounded-lg border p-3 print:border-0 print:p-0 ${n > 0 ? "print:hidden" : ""}`}>
                <h3 className="font-medium">Check-in on {day(c.heldOn)}</h3>
                {plan.goals.some((g) => g.id in c.levels) ? (
                  <p className="text-sm tabular-nums">
                    {plan.goals
                      .filter((g) => g.id in c.levels)
                      .map((g) => `${g.competency}: ${c.levels[g.id]}`)
                      .join(" · ")}
                  </p>
                ) : null}
                {c.note ? <p className="text-sm whitespace-pre-line">{c.note}</p> : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">No check-ins yet. When you meet, the levels you agree show here.</p>
        )}
      </section>

      <section aria-labelledby="notes-heading" className="space-y-4 print:hidden">
        <h2 id="notes-heading" className="text-2xl font-semibold">
          Notes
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

      <section aria-labelledby="sharing-heading" className="space-y-3 print:hidden">
        <h2 id="sharing-heading" className="text-2xl font-semibold">
          Sharing with your manager
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {link.hasManager
            ? "Your manager sees this plan only if you turn this on, including its earlier notes and check-ins. They can add notes and their own view of each goal. You can turn it off at any time, and they lose access straight away."
            : "Your team has no manager in Talentz yet. If one is added, they see this plan only if you turn this on."}
        </p>
        <SharingToggle token={token} on={plan.sharedWithManager} />
      </section>
    </main>
  );
}
