import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AddToCalendar } from "@/components/calendar/add-to-calendar";
import { PageSkeleton } from "@/components/page-skeleton";
import { levelsToGo } from "@/components/plans/goal-progress";
import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { getTeamPlan } from "@/lib/data/manager-plans";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { goalProgress } from "@/lib/dev-plans/progress";
import { ACTION_KIND_LABELS } from "@/lib/dev-plans/validate";
import { isUuid } from "@/lib/ids";
import { ManagerLevelForm, ManagerNoteForm } from "./manager-plan-forms";

export const metadata: Metadata = { title: "Development plan · Talentz" };

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const when = (d: Date) => d.toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const AUTHOR = { person: "They wrote", practitioner: "From the people team", manager: "You wrote" } as const;
const STATUS = { not_started: "Not started", in_progress: "In progress", done: "Done" } as const;

export default function ManagerPlanPage({ params }: PageProps<"/manager/plans/[planId]">) {
  return (
    <div className="max-w-4xl space-y-8">
      <p className="text-sm text-muted-foreground">
        <Link href="/manager" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <span aria-hidden="true">← </span>Your teams
        </Link>
      </p>
      <Suspense fallback={<PageSkeleton />}>
        <Plan params={params} />
      </Suspense>
    </div>
  );
}

async function Plan({ params }: { params: Promise<{ planId: string }> }) {
  const { planId } = await params;
  const manager = await requireManager();
  if (!isUuid(planId)) notFound();
  const plan = await getTeamPlan(getDb(), manager.orgId, manager.userId, planId);
  if (!plan) notFound();
  const latest = Object.fromEntries(goalProgress(plan.goals, plan.checkIns, isoDay(plan.createdAt)).map((p) => [p.goalId, p.latest]));
  return (
    <>
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">{plan.title}</h1>
        <p className="text-sm text-muted-foreground" data-testid="manager-plan-person">
          {plan.person.name}
          {plan.person.jobTitle ? `, ${plan.person.jobTitle}` : ""}
          {plan.person.team ? ` · ${plan.person.team}` : ""}
        </p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {plan.person.name} chose to share this plan with you. If they stop sharing, it disappears from your view straight away.
          {plan.nextCheckInOn && plan.checkInRhythm !== "none" ? ` Next check-in: ${day(plan.nextCheckInOn)}.` : ""}
        </p>
        {plan.nextCheckInOn && plan.checkInRhythm !== "none" && plan.nextCheckInOn >= isoDay(new Date()) ? (
          <AddToCalendar href={`/manager/calendar/check-in/${plan.id}`} label="Add check-in to calendar" mayChange />
        ) : null}
      </header>

      <section aria-labelledby="goals-heading" className="space-y-4">
        <h2 id="goals-heading" className="text-2xl font-semibold">
          Goals
        </h2>
        <p id="scale-hint" className="max-w-2xl text-sm text-muted-foreground">
          Levels go from 1 to 5: 1 means just starting, 5 means they could teach others.
        </p>
        <ol className="space-y-4">
          {plan.goals.map((g) => (
            <li key={g.id} className="space-y-4 rounded-xl border bg-card p-5 shadow-sm" data-testid="manager-goal">
              <div className="space-y-1">
                <h3 className="text-lg font-semibold">{g.competency}</h3>
                <p className="text-sm">
                  Agreed level now: {latest[g.id]} of 5. Aiming for {g.targetLevel} of 5 ({levelsToGo(g.targetLevel - latest[g.id]).toLowerCase()}).
                </p>
                <p className="text-sm text-muted-foreground">
                  {g.selfLevel ? `Their own view: ${g.selfLevel} of 5.` : "They haven't given their own view yet."}
                </p>
                {g.why ? <p className="text-sm whitespace-pre-line text-muted-foreground">{g.why}</p> : null}
              </div>
              <ManagerLevelForm planId={plan.id} goalId={g.id} competency={g.competency} value={g.managerLevel} />
              {g.actions.length ? (
                <div className="space-y-1">
                  <h4 className="text-sm font-medium">Actions</h4>
                  <ul className="space-y-1 text-sm">
                    {g.actions.map((a) => (
                      <li key={a.id}>
                        {a.text} <span className="text-muted-foreground">({ACTION_KIND_LABELS[a.kind]}, {STATUS[a.status]}{a.dueOn ? `, by ${day(a.dueOn)}` : ""})</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="check-ins-heading" className="space-y-4">
        <h2 id="check-ins-heading" className="text-2xl font-semibold">
          Check-ins
        </h2>
        {plan.checkIns.length ? (
          <ol className="space-y-3" data-testid="manager-check-ins">
            {[...plan.checkIns].reverse().map((c) => (
              <li key={c.id} className="space-y-1 rounded-lg border p-3">
                <h3 className="font-medium">Check-in on {day(c.heldOn)}</h3>
                {plan.goals.some((g) => g.id in c.levels) ? (
                  <p className="text-sm tabular-nums">
                    {plan.goals
                      .filter((g) => g.id in c.levels)
                      .map((g) => `${g.competency}: ${c.levels[g.id]} of 5`)
                      .join(" · ")}
                  </p>
                ) : null}
                {c.note ? <p className="text-sm whitespace-pre-line">{c.note}</p> : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">No check-ins recorded yet.</p>
        )}
      </section>

      <section aria-labelledby="notes-heading" className="space-y-4">
        <h2 id="notes-heading" className="text-2xl font-semibold">
          Notes
        </h2>
        {plan.notes.length ? (
          <ul className="space-y-3" data-testid="manager-notes">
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
        <ManagerNoteForm planId={plan.id} />
      </section>
    </>
  );
}
