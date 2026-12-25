import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { listSharedReports } from "@/lib/data/feedback-report";
import { listManagerCohorts } from "@/lib/data/cohorts";
import { listManagerRoles } from "@/lib/data/succession";
import { listManagerReviews } from "@/lib/data/talent-reviews";
import { listTeamPlans } from "@/lib/data/manager-plans";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { type AgreedWithTeam, ManagerActions } from "./manager-actions";
import { getTalkGuide } from "@/lib/data/talk-guide";
import { openTeamActions } from "@/lib/data/team-actions";
import { listTeamChanges, openManagerActions } from "@/lib/data/team-changes";
import { plainDay } from "@/lib/tasks/file";
import { managerTeams, teamAssessments } from "@/lib/data/team-results";

export const metadata: Metadata = { title: "Your teams · Talentz" };

const linkClass = "font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const when = (d: Date) => d.toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });

/** Manager home: their teams and the surveys their teams took part in. */
export default function ManagerHomePage() {
  return (
    <div className="space-y-6">
      <h1 id="page-heading" tabIndex={-1} className="outline-hidden text-3xl font-semibold">Your teams</h1>
      <Suspense fallback={<PageSkeleton />}>
        <ManagerHome />
      </Suspense>
    </div>
  );
}

async function ManagerHome() {
  const manager = await requireManager();
  const db = getDb();
  const [teams, surveys, changes, plans, reports, cohorts, reviews, roles] = await Promise.all([
    managerTeams(db, manager.orgId, manager.userId),
    teamAssessments(db, manager.orgId, manager.userId),
    listTeamChanges(db, manager.orgId, manager.userId),
    listTeamPlans(db, manager.orgId, manager.userId),
    listSharedReports(db, manager.orgId, manager.userId),
    listManagerCohorts(db, manager.orgId, manager.userId),
    listManagerReviews(db, manager.orgId, manager.userId),
    listManagerRoles(db, manager.orgId, manager.userId),
  ]);
  const [changeActions, agreed] = await Promise.all([openManagerActions(db, manager.orgId, manager.userId, changes), openTeamActions(db, manager.orgId, manager.userId)]);
  // A reopened survey, or a team held back since, has no guide to link to.
  const teamActions = await Promise.all(
    agreed.map(async (a): Promise<AgreedWithTeam> => ({
      id: a.id,
      title: a.title,
      due: a.dueOn ?? undefined,
      status: a.status,
      doneOn: a.doneOn,
      agreed: { surveyId: a.survey.id, survey: a.survey.name, teamId: a.team.id, team: a.team.name, hasGuide: Boolean(await getTalkGuide(db, manager.orgId, manager.userId, a.survey.id, a.team.id)) },
    })),
  );
  const day = (a: { due?: string }) => plainDay(a.due) ?? "9999";
  const actions = [...changeActions, ...teamActions].sort((a, b) => day(a).localeCompare(day(b)));
  return (
    <div className="max-w-3xl space-y-8">
      {teams.length === 0 ? (
        <section aria-labelledby="no-teams-heading" className="space-y-2 rounded-xl border bg-card p-6 shadow-sm" data-testid="manager-no-teams">
          <h2 id="no-teams-heading" className="text-xl font-semibold">
            No teams yet
          </h2>
          <p className="text-sm">
            {manager.orgName} hasn&apos;t added you to a team yet. Once it does, your team&apos;s survey results will
            appear here.
          </p>
        </section>
      ) : (
        <>
          <p className="text-sm" data-testid="manager-teams">
            You manage {teams.map((t) => t.name).join(", ")}.
          </p>
          {actions.length ? (
            <section aria-labelledby="actions-heading" className="space-y-3" data-testid="manager-actions">
              <h2 id="actions-heading" className="text-2xl font-semibold">
                Your open actions
              </h2>
              <p className="text-sm text-muted-foreground">
                From change plans that name you as the owner, and what you agreed with your teams after a survey. The people running the change or survey see the status you set.
              </p>
              <ManagerActions today={isoDay(new Date())} groups={[{ key: "open", title: null, actions }]} />
            </section>
          ) : null}
          <section aria-labelledby="surveys-heading" className="space-y-3">
            <h2 id="surveys-heading" className="text-2xl font-semibold">
              Survey results
            </h2>
            {surveys.length ? (
              <ul className="divide-y rounded-xl border bg-card shadow-sm" data-testid="manager-surveys">
                {surveys.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-2 p-4">
                    <Link href={`/manager/results/${s.id}`} className={linkClass}>
                      {s.name}
                      {s.round > 1 ? ` (survey ${s.round})` : ""}
                    </Link>
                    <span className="text-sm text-muted-foreground">
                      Finished · started {when(s.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No finished survey has results for your teams yet. Results show here once a survey has finished.</p>
            )}
            {surveys.length ? (
              <p className="text-sm">
                <Link href="/manager/impact" className={linkClass}>
                  See your teams over time
                </Link>
              </p>
            ) : null}
          </section>
          <section aria-labelledby="plans-heading" className="space-y-3">
            <h2 id="plans-heading" className="text-2xl font-semibold">
              Development plans shared with you
            </h2>
            {plans.length ? (
              <ul className="divide-y rounded-xl border bg-card shadow-sm" data-testid="manager-plans">
                {plans.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-2 p-4">
                    <Link href={`/manager/plans/${p.id}`} className={linkClass}>
                      {p.person}: {p.title}
                    </Link>
                    <span className="text-sm text-muted-foreground">
                      {[p.team, p.nextCheckInOn ? `Next check-in ${when(new Date(`${p.nextCheckInOn}T00:00:00Z`))}` : null].filter(Boolean).join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No one on your teams has shared a plan with you yet. People choose whether to share their own plan.
              </p>
            )}
          </section>
          {reports.length ? (
            <section aria-labelledby="reports-heading" className="space-y-3">
              <h2 id="reports-heading" className="text-2xl font-semibold">
                360 reports shared with you
              </h2>
              <ul className="divide-y rounded-xl border bg-card shadow-sm" data-testid="manager-360s">
                {reports.map((r) => (
                  <li key={r.id} className="p-4">
                    <Link href={`/manager/feedback/${r.id}`} className={linkClass}>
                      {r.person}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {reviews.length ? (
            <section aria-labelledby="reviews-heading" className="space-y-3">
              <h2 id="reviews-heading" className="text-2xl font-semibold">
                Talent reviews
              </h2>
              <ul className="divide-y rounded-xl border bg-card shadow-sm" data-testid="manager-reviews">
                {reviews.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 p-4">
                    <Link href={`/manager/reviews/${r.id}`} className={linkClass}>
                      {r.name}
                    </Link>
                    <span className="text-sm text-muted-foreground">
                      {r.status === "open" ? "Open for your proposals" : "Closed"} · {r.people === 1 ? "1 of your people" : `${r.people} of your people`}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {roles.length ? (
            <section aria-labelledby="succession-heading" className="space-y-3">
              <h2 id="succession-heading" className="text-2xl font-semibold">
                Succession
              </h2>
              <ul className="divide-y rounded-xl border bg-card shadow-sm" data-testid="manager-roles">
                {roles.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 p-4">
                    <Link href={`/manager/succession/${r.id}`} className={linkClass}>
                      {r.title}
                    </Link>
                    <span className="text-sm text-muted-foreground">
                      {r.successors === 1 ? "1 possible successor" : `${r.successors} possible successors`}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {cohorts.length ? (
            <section aria-labelledby="cohorts-heading" className="space-y-3">
              <h2 id="cohorts-heading" className="text-2xl font-semibold">
                360 cohort roll-ups
              </h2>
              <ul className="divide-y rounded-xl border bg-card shadow-sm" data-testid="manager-cohorts">
                {cohorts.map((c) => (
                  <li key={c.id} className="p-4">
                    <Link href={`/manager/cohorts/${c.id}`} className={linkClass}>
                      {c.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {changes.length ? (
            <section aria-labelledby="changes-heading" className="space-y-3">
              <h2 id="changes-heading" className="text-2xl font-semibold">
                Changes affecting your teams
              </h2>
              <ul className="divide-y rounded-xl border bg-card shadow-sm" data-testid="manager-changes">
                {changes.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-2 p-4">
                    <Link href={`/manager/changes/${c.id}`} className={linkClass}>
                      {c.name}
                    </Link>
                    <span className="text-sm text-muted-foreground">
                      Starts {when(new Date(`${c.startDate}T00:00:00Z`))}
                      {c.goLiveDate ? ` · goes live ${when(new Date(`${c.goLiveDate}T00:00:00Z`))}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
      <section aria-labelledby="privacy-heading" className="space-y-2">
        <h2 id="privacy-heading" className="text-lg font-semibold">
          What you can see here
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Results only for your own teams, only once a survey has finished, and only when at least 5 people on a team have answered.</li>
          <li>A team&apos;s results stay hidden if they could be worked out by comparing it with your other teams or the whole organization.</li>
          <li>The main themes in comments that at least 5 people raised, never the comments themselves.</li>
          <li>Never who was asked to answer or who did.</li>
          <li>Development plans only when the person shares theirs with you. Survey answers are never linked to a plan.</li>
          <li>A person&apos;s 360 report only when they share it with you: everyone&apos;s ratings together, never a group&apos;s, and never the comments.</li>
          <li>Talent reviews for your own people: propose a placement and see what was agreed. In a calibration meeting with the shared view on, you see everyone&apos;s agreed placement, but no other team&apos;s notes or proposals.</li>
          <li>Key roles on your teams, read-only: your own people as successors, and only a count of anyone else.</li>
          <li>Combined 360 figures for a group only when at least 5 of the people are on your teams, never anyone&apos;s own.</li>
        </ul>
      </section>
    </div>
  );
}
