import { OnThisPage } from "@/components/on-this-page";
import { BackLink } from "@/components/back-link";
import { FocusOnMount } from "@/components/focus-on-mount";
import type { Metadata } from "next";
import { RevealName } from "@/components/reveal-name";
import { revealNameAction } from "../../reveal-actions";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { AddToCalendar } from "@/components/calendar/add-to-calendar";
import { GoalProgressCard } from "@/components/plans/goal-progress";
import { PrintPageButton } from "@/components/print-page-button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getPlan, listCompetencySets } from "@/lib/data/dev-plans";
import { isoDay, isOverdue, RHYTHM_LABELS } from "@/lib/dev-plans/check-ins";
import { actionCounts, goalProgress } from "@/lib/dev-plans/progress";
import { ACTION_KIND_LABELS, ACTION_STATUS_LABELS } from "@/lib/dev-plans/validate";
import { isUuid } from "@/lib/ids";
import { nextStepHint } from "@/lib/data/talent-grid";
import { NextStepIdeas } from "../next-step-ideas";
import { formatGap } from "@/lib/report/gap";
import {
  addActionAction,
  addGoalAction,
  addNoteAction,
  deleteActionAction,
  deleteCheckInAction,
  deleteGoalAction,
  deletePlanAction,
  recordCheckInAction,
  setRhythmAction,
  updateActionAction,
  updateGoalAction,
  updatePlanAction,
} from "../actions";
import {
  ActionForm,
  CheckInForm,
  ConfirmButton,
  GoalForm,
  NoteForm,
  PlanDetailsForm,
  PlanLinkPanel,
  PlanLive,
  PlanStatusButton,
  RhythmForm,
  SuggestActions,
} from "../plan-forms";

export const metadata: Metadata = { title: "Development plan · Talentz" };

const summaryClass =
  "cursor-pointer rounded-sm text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** A yyyy-mm-dd date as "Dec 13, 2026". */
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });
const when = (d: Date) => d.toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });
const AUTHOR = { person: "They wrote", practitioner: "A practitioner wrote", manager: "Their manager wrote" } as const;

export default function PlanPage({ params, searchParams }: PageProps<"/dashboard/plans/[planId]">) {
  return (
    <div className="max-w-4xl space-y-8 [&_h2]:scroll-mt-8">
      <BackLink href="/dashboard/plans">Development plans</BackLink>
      <Suspense fallback={<PageSkeleton />}>
        <Plan params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Plan({
  params,
  searchParams,
}: {
  params: Promise<{ planId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { planId } = await params;
  const fromReview = (await searchParams).review;
  const practitioner = await requirePractitioner();
  if (!isUuid(planId)) notFound();
  const db = getDb();
  const [plan, sets] = await Promise.all([getPlan(db, practitioner.orgId, planId), listCompetencySets(db, practitioner.orgId)]);
  if (!plan) notFound();
  const open = plan.status === "open";
  // From a talent review: the box's suggested step, looked up on the server and shown as a hint only.
  const hint = open && typeof fromReview === "string" && isUuid(fromReview) ? await nextStepHint(db, practitioner.orgId, fromReview, plan.person.id) : null;
  const about = [plan.person.jobTitle, plan.person.team].filter(Boolean).join(", ");
  const today = isoDay(new Date());
  const progress = goalProgress(plan.goals, plan.checkIns, isoDay(plan.createdAt));
  const latest = Object.fromEntries(progress.map((p) => [p.goalId, p.latest]));
  const counts = actionCounts(plan.goals, today);
  const overdue = plan.goals.flatMap((g) => g.actions.filter((a) => isOverdue(a, today)).map((a) => ({ ...a, competency: g.competency })));
  const checkInsNewestFirst = [...plan.checkIns].reverse();

  return (
    <>
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">
          {plan.title}: {plan.person.name}
        </h1>
        <p className="text-sm text-muted-foreground" data-testid="plan-summary">
          {about ? `${about}. ` : ""}
          {open ? "Open" : `Closed${plan.closedAt ? ` on ${plan.closedAt.toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" })}` : ""}`}.
          {plan.reviewOn ? ` Review on ${day(plan.reviewOn)}.` : ""}
          {open && plan.nextCheckInOn ? ` Next check-in on ${day(plan.nextCheckInOn)}.` : ""}
        </p>
        {plan.person.pseudonymous && practitioner.role === "owner" ? (
          <p className="text-sm">
            <RevealName code={plan.person.code} reveal={revealNameAction.bind(null, "person", plan.person.id)} />
          </p>
        ) : null}
        <p className="max-w-2xl text-sm text-muted-foreground">
          {plan.person.pseudonymous
            ? `This plan is about a named person, shown here as ${plan.person.code} because pseudonymous mode is on. The person knows about the plan, and an owner can reveal their name. It is never filled from survey answers.`
            : `This plan is about ${plan.person.name} by name, so it is not anonymous. It is never filled from survey answers.`}
        </p>
        <PrintPageButton />
      </header>

      <PlanLive />
      {open ? null : (
        <p className="rounded-lg border bg-muted/40 p-4 text-sm" data-testid="plan-closed">
          This plan is closed, so it can&apos;t be changed. Reopen it to make changes.
        </p>
      )}

      <OnThisPage
        sections={[
          { id: "goals-heading", label: "Goals" },
          ...(plan.goals.length ? [{ id: "progress-heading", label: "Progress" }] : []),
          { id: "check-ins-heading", label: "Check-ins" },
          ...(open ? [{ id: "add-goal-heading", label: "Add a goal" }] : []),
          { id: "notes-heading", label: "Notes" },
          { id: "link-heading", label: `${plan.person.name}'s own page` },
          { id: "details-heading", label: "Plan details" },
        ]}
      />

      <section aria-labelledby="goals-heading" className="space-y-4">
        <h2 id="goals-heading" tabIndex={-1} className="text-2xl font-semibold outline-none">
          Goals
        </h2>
        {plan.goals.length === 0 ? (
          <p className="text-sm text-muted-foreground">No goals yet.{open ? " Add the first one below." : ""}</p>
        ) : (
          <ol className="space-y-4">
            {plan.goals.map((g, n) => (
              <li key={g.id} className="space-y-4 rounded-xl border bg-card p-5 shadow-sm" data-testid="goal">
                <div className="space-y-1">
                  <h3 className="text-lg font-semibold">{g.competency}</h3>
                  <p className="text-sm tabular-nums" data-testid="goal-levels">
                    {plan.checkIns.length ? `Started at ${g.currentLevel} · ` : ""}Now {latest[g.id]} · Aim {g.targetLevel} · Gap{" "}
                    {formatGap(g.targetLevel - latest[g.id])}
                  </p>
                  <p className="text-sm text-muted-foreground" data-testid="goal-self">
                    {g.selfLevel ? `Their own view: ${g.selfLevel}` : "They haven't given their own view yet."}
                  </p>
                  {g.managerLevel ? (
                    <p className="text-sm text-muted-foreground" data-testid="goal-manager">
                      Their manager&apos;s view: {g.managerLevel} of 5
                    </p>
                  ) : null}
                  {g.why ? <p className="text-sm text-muted-foreground whitespace-pre-line">{g.why}</p> : null}
                </div>

                <div className="space-y-2">
                  <h4 id={`actions-${g.id}`} tabIndex={-1} className="font-medium outline-none">
                    Actions<span className="sr-only"> for {g.competency}</span>
                  </h4>
                  {g.actions.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No actions yet.</p>
                  ) : (
                    <ul className="space-y-3">
                      {g.actions.map((a, m) => (
                        <li key={a.id} className="space-y-2 rounded-lg border p-3" data-testid="action">
                          <p className="text-sm font-medium">{a.text}</p>
                          <p className="text-xs text-muted-foreground">
                            {ACTION_KIND_LABELS[a.kind]} · {ACTION_STATUS_LABELS[a.status]}
                            {a.dueOn ? ` · Due ${day(a.dueOn)}` : ""}
                            {isOverdue(a, today) ? <strong className="font-semibold text-destructive"> · Overdue</strong> : null}
                          </p>
                          {open ? (
                            <details className="space-y-3 print:hidden">
                              <summary className={summaryClass}>
                                Change<span className="sr-only"> action {m + 1} of {g.competency}</span>
                              </summary>
                              <div className="space-y-3 pt-3">
                                <ActionForm
                                  action={updateActionAction.bind(null, plan.id, a.id)}
                                  values={{ text: a.text, kind: a.kind, dueOn: a.dueOn ?? "", status: a.status }}
                                  submitLabel="Save action"
                                  labelContext={`${m + 1} of ${g.competency}`}
                                  idPrefix={`action-${a.id}`}
                                />
                                <ConfirmButton
                                  id={`remove-action-${a.id}`}
                                  question="Remove this action?"
                                  label="Remove action"
                                  labelContext={`${m + 1} of ${g.competency}`}
                                  confirmLabel="Yes, remove it"
                                  run={deleteActionAction.bind(null, plan.id, a.id)}
                                  doneFocusId={`actions-${g.id}`}
                                  doneMessage="Action removed."
                                />
                              </div>
                            </details>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {open ? (
                  <div className="space-y-3 print:hidden">
                    <SuggestActions planId={plan.id} goalId={g.id} competency={g.competency} />
                    <details>
                      <summary className={summaryClass}>
                        Add an action<span className="sr-only"> to {g.competency}</span>
                      </summary>
                      <div className="pt-3">
                        <ActionForm
                          action={addActionAction.bind(null, plan.id, g.id)}
                          submitLabel="Add action"
                          labelContext={`to ${g.competency}`}
                          idPrefix={`new-action-${g.id}`}
                        />
                      </div>
                    </details>
                    <details>
                      <summary className={summaryClass}>
                        Change goal<span className="sr-only"> {n + 1}, {g.competency}</span>
                      </summary>
                      <div className="space-y-3 pt-3">
                        <GoalForm
                          action={updateGoalAction.bind(null, plan.id, g.id)}
                          sets={sets}
                          values={{ competency: g.competency, currentLevel: String(g.currentLevel), targetLevel: String(g.targetLevel), why: g.why }}
                          submitLabel="Save goal"
                          labelContext={`${n + 1}, ${g.competency}`}
                          idPrefix={`goal-${g.id}`}
                        />
                        <ConfirmButton
                          id={`remove-goal-${g.id}`}
                          question={`Remove the goal ${g.competency} and its actions?`}
                          label="Remove goal"
                          labelContext={`${n + 1}, ${g.competency}`}
                          confirmLabel="Yes, remove it"
                          run={deleteGoalAction.bind(null, plan.id, g.id)}
                          doneFocusId="goals-heading"
                          doneMessage="Goal removed."
                        />
                      </div>
                    </details>
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </section>

      {plan.goals.length ? (
        <section aria-labelledby="progress-heading" className="space-y-4">
          <h2 id="progress-heading" className="text-2xl font-semibold">
            Progress
          </h2>
          <p className="text-sm" data-testid="action-counts">
            {counts.total
              ? `${counts.done} of ${counts.total} action${counts.total === 1 ? "" : "s"} done.${counts.overdue ? ` ${counts.overdue} overdue.` : ""}`
              : "No actions yet."}
          </p>
          {overdue.length ? (
            <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="overdue-actions" aria-label="Overdue actions">
              {overdue.map((a) => (
                <li key={a.id}>
                  {a.text} ({a.competency}), due {day(a.dueOn!)}
                </li>
              ))}
            </ul>
          ) : null}
          <ul className="space-y-4">
            {progress.map((p) => (
              <GoalProgressCard key={p.goalId} goal={p} />
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="check-ins-heading" className="space-y-4">
        <h2 id="check-ins-heading" tabIndex={-1} className="text-2xl font-semibold outline-none">
          Check-ins
        </h2>
        <p className="text-sm" data-testid="next-check-in">
          {plan.checkInRhythm === "none"
            ? "No check-in rhythm is set, so no reminders are sent."
            : `${RHYTHM_LABELS[plan.checkInRhythm]}. ${plan.nextCheckInOn ? `Next check-in on ${day(plan.nextCheckInOn)}.` : "No check-in is due until the review date changes."}`}
        </p>
        {open && plan.checkInRhythm !== "none" && plan.nextCheckInOn && plan.nextCheckInOn >= today ? (
          <AddToCalendar href={`/dashboard/calendar/check-in/${plan.id}`} label="Add check-in to calendar" mayChange />
        ) : null}
        {open ? (
          <div className="print:hidden">
            <RhythmForm action={setRhythmAction.bind(null, plan.id)} value={plan.checkInRhythm} idPrefix="rhythm" />
          </div>
        ) : null}
        {checkInsNewestFirst.length ? (
          <ol className="space-y-3" data-testid="check-ins">
            {checkInsNewestFirst.map((c) => (
              <li key={c.id} className="print-keep space-y-2 rounded-lg border p-3" data-testid="check-in">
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
                {open ? (
                  <div className="print:hidden">
                    <ConfirmButton
                      id={`remove-check-in-${c.id}`}
                      question="Remove this check-in and the levels recorded at it?"
                      label="Remove check-in"
                      labelContext={`on ${day(c.heldOn)}`}
                      confirmLabel="Yes, remove it"
                      run={deleteCheckInAction.bind(null, plan.id, c.id)}
                      doneFocusId="check-ins-heading"
                      doneMessage="Check-in removed."
                    />
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">No check-ins yet.</p>
        )}
        {open ? (
          <div className="space-y-3 print:hidden">
            <h3 className="text-lg font-semibold">Record a check-in</h3>
            <CheckInForm
              action={recordCheckInAction.bind(null, plan.id, plan.goals.map((g) => g.id))}
              goals={plan.goals.map((g) => ({ id: g.id, competency: g.competency, latest: latest[g.id] }))}
              today={today}
              idPrefix="check-in"
            />
          </div>
        ) : null}
      </section>

      {open ? (
        <section aria-labelledby="add-goal-heading" className="space-y-4 print:hidden">
          <h2 id="add-goal-heading" tabIndex={-1} className="text-2xl font-semibold focus-visible:outline-2 focus-visible:outline-ring">
            Add a goal
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Pick a competency from a set, or type your own. Levels use the same 1 to 5 scale as surveys; set them with
            the person, not from survey results.
          </p>
          {hint ? <FocusOnMount id="add-goal-heading" /> : null}
          {hint ? (
            <div className="max-w-2xl space-y-1 rounded-lg bg-secondary/60 px-4 py-3 text-sm" data-testid="next-step-hint">
              <p className="font-medium">Suggested starting point from {hint.review}</p>
              <p>{hint.box.nextStep}</p>
              <p className="text-muted-foreground">
                Agree the goal with them and write it in your own words: they, and their manager if they share the plan, can read it.
              </p>
              <NextStepIdeas planId={plan.id} reviewId={fromReview as string} />
            </div>
          ) : null}
          <GoalForm action={addGoalAction.bind(null, plan.id)} sets={sets} submitLabel="Add goal" idPrefix="new-goal" />
        </section>
      ) : null}

      <section aria-labelledby="notes-heading" className="space-y-4">
        <h2 id="notes-heading" className="text-2xl font-semibold">
          Notes
        </h2>
        {plan.notes.length ? (
          <ul className="space-y-3" data-testid="notes">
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
        {open ? (
          <div className="print:hidden">
            <NoteForm action={addNoteAction.bind(null, plan.id)} idPrefix="note" />
          </div>
        ) : null}
      </section>

      <section aria-labelledby="link-heading" className="space-y-4 print:hidden">
        <h2 id="link-heading" className="text-2xl font-semibold">
          {plan.person.name}&apos;s own page
        </h2>
        <ul className="space-y-1 text-sm" data-testid="link-facts">
          <li>
            {plan.hasLink && plan.linkSentAt ? `A private link was last made on ${when(plan.linkSentAt)}.` : "No private link has been made yet."}
          </li>
          <li>
            {plan.noticeAcceptedAt
              ? `They read the plan notice and opened their plan on ${when(plan.noticeAcceptedAt)}${plan.noticeAcceptedVia === "copy" ? ", from a link that was copied rather than emailed" : ""}.`
              : "They haven't opened their plan yet."}
          </li>
          <li>
            {plan.sharedWithManager
              ? `They share this plan with their manager${plan.sharingChangedAt ? ` (since ${when(plan.sharingChangedAt)})` : ""}.`
              : "They don't share this plan with their manager. Only they can turn that on."}
          </li>
        </ul>
        {open ? (
          <>
            <p className="max-w-2xl text-sm text-muted-foreground">
              On their page they read who can see the plan, then give their own view of each goal, mark actions done
              and add notes. No account is needed. A new link replaces the old one.
            </p>
            {plan.person.pseudonymous && practitioner.role !== "owner" ? (
              <p className="text-sm" data-testid="link-owner-only">
                While pseudonymous mode is on, only an owner can make a link to their page, because it shows their name.
              </p>
            ) : (
              <PlanLinkPanel planId={plan.id} sent={plan.hasLink} />
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Their link stopped working when the plan was closed. Reopen the plan to send a new one.</p>
        )}
      </section>

      <section aria-labelledby="details-heading" className="space-y-4 print:hidden">
        <h2 id="details-heading" className="text-2xl font-semibold">
          Plan details
        </h2>
        {open ? (
          <PlanDetailsForm
            action={updatePlanAction.bind(null, plan.id)}
            values={{ title: plan.title, reviewOn: plan.reviewOn ?? "" }}
            submitLabel="Save details"
            idPrefix="plan"
          />
        ) : null}
        <PlanStatusButton planId={plan.id} status={plan.status} />
        <ConfirmButton
          id="delete-plan"
          question={`Delete this plan for ${plan.person.name}, with all its goals and actions? This can't be undone.`}
          label="Delete plan"
          confirmLabel="Yes, delete the plan"
          run={deletePlanAction.bind(null, plan.id)}
        />
      </section>
    </>
  );
}
