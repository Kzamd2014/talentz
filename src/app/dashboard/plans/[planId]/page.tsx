import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getPlan, listCompetencySets } from "@/lib/data/dev-plans";
import { ACTION_KIND_LABELS, ACTION_STATUS_LABELS } from "@/lib/dev-plans/validate";
import { isUuid } from "@/lib/ids";
import { formatGap } from "@/lib/report/gap";
import {
  addActionAction,
  addGoalAction,
  deleteActionAction,
  deleteGoalAction,
  deletePlanAction,
  updateActionAction,
  updateGoalAction,
  updatePlanAction,
} from "../actions";
import { ActionForm, ConfirmButton, GoalForm, PlanDetailsForm, PlanLive, PlanStatusButton } from "../plan-forms";

export const metadata: Metadata = { title: "Development plan · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const summaryClass =
  "cursor-pointer rounded-sm text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** A yyyy-mm-dd date as "13 Dec 2026". */
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export default function PlanPage({ params }: PageProps<"/dashboard/plans/[planId]">) {
  return (
    <div className="max-w-4xl space-y-8">
      <p className="text-sm text-muted-foreground">
        <Link href="/dashboard/plans" className={linkClass}>
          <span aria-hidden="true">← </span>Development plans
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
  const practitioner = await requirePractitioner();
  if (!isUuid(planId)) notFound();
  const db = getDb();
  const [plan, sets] = await Promise.all([getPlan(db, practitioner.orgId, planId), listCompetencySets(db, practitioner.orgId)]);
  if (!plan) notFound();
  const open = plan.status === "open";
  const about = [plan.person.jobTitle, plan.person.team].filter(Boolean).join(", ");

  return (
    <>
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">
          {plan.title}: {plan.person.name}
        </h1>
        <p className="text-sm text-muted-foreground" data-testid="plan-summary">
          {about ? `${about}. ` : ""}
          {open ? "Open" : `Closed${plan.closedAt ? ` on ${plan.closedAt.toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" })}` : ""}`}.
          {plan.reviewOn ? ` Review on ${day(plan.reviewOn)}.` : ""}
        </p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          This plan is about {plan.person.name} by name, so it is not anonymous. It is never filled from survey answers.
        </p>
      </header>

      <PlanLive />
      {open ? null : (
        <p className="rounded-lg border bg-muted/40 p-4 text-sm" data-testid="plan-closed">
          This plan is closed, so it can&apos;t be changed. Reopen it to make changes.
        </p>
      )}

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
                    Now {g.currentLevel} · Aim {g.targetLevel} · Gap {formatGap(g.targetLevel - g.currentLevel)}
                  </p>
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
                          </p>
                          {open ? (
                            <details className="space-y-3">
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
                  <div className="space-y-3">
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

      {open ? (
        <section aria-labelledby="add-goal-heading" className="space-y-4">
          <h2 id="add-goal-heading" className="text-2xl font-semibold">
            Add a goal
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Pick a competency from a set, or type your own. Levels use the same 1 to 5 scale as surveys; set them with
            the person, not from survey results.
          </p>
          <GoalForm action={addGoalAction.bind(null, plan.id)} sets={sets} submitLabel="Add goal" idPrefix="new-goal" />
        </section>
      ) : null}

      <section aria-labelledby="details-heading" className="space-y-4">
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
