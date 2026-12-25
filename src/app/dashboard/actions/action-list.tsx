"use client";

import Link from "next/link";
import { ActionStatusMessage, ActionStatusSelect } from "@/components/action-status";
import { useActionStatuses } from "@/components/use-action-statuses";
import type { PlanAction } from "@/lib/data/plan-actions";
import { EVERYONE, KIND_WORDS } from "@/lib/comms/validate";
import type { ActionStatus } from "@/lib/dev-plans/validate";
import { type DueGroup, DUE_SOON_DAYS, dueGroup, mediumDay } from "@/lib/plan/progress";
import { OFFLINE, orOffline } from "@/lib/or-offline";
import { cn } from "@/lib/utils";
import { ConfirmButton } from "../plans/plan-forms";
import { removeAgreedActionAction, setActionStatusAction } from "./actions";

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const GROUPS: { key: DueGroup; title: string }[] = [
  { key: "overdue", title: "Overdue" },
  { key: "soon", title: `Due in the next ${DUE_SOON_DAYS} days` },
  { key: "later", title: "Due later" },
  { key: "no-date", title: "No due date" },
  { key: "done", title: "Done" },
];
const keyOf = (a: PlanAction) => `${a.source.id}-${a.id}`;
const KIND = { "action-plan": "Survey", "change-plan": "Change project", comms: "Change project", "team-action": "Agreed with the team after the survey" } as const;
const sourceHref = ({ kind, id }: PlanAction["source"]) =>
  ({
    "action-plan": `/dashboard/assessments/${id}/plan`,
    "change-plan": `/dashboard/changes/${id}/plan`,
    comms: `/dashboard/changes/${id}/comms`,
    "team-action": `/dashboard/assessments/${id}/results`,
  })[kind];
const SOURCE_PAGE = { "action-plan": "plan", "change-plan": "plan", comms: "messages and training", "team-action": "results" } as const;
/** A message has gone out or it hasn't. */
const COMM_STATUSES = ["not_started", "done"] as const;

const audienceOf = (comm: NonNullable<PlanAction["comm"]>) => (comm.audience === EVERYONE ? "everyone" : comm.audience);
/** Messages for different groups can share a title, so the audience goes in the name. */
const nameOf = (a: PlanAction) => (a.comm ? `${a.title} for ${audienceOf(a.comm)}` : a.title);

function who(a: PlanAction) {
  if (!a.comm) return [a.owner ? `Owner: ${a.owner}` : "No owner yet"];
  return [`${KIND_WORDS[a.comm.kind]} for ${audienceOf(a.comm)}`, a.owner ? `From ${a.owner}` : ""];
}

function dueText(a: PlanAction, status: ActionStatus, today: string) {
  if (status === "done") return a.doneOn && a.status === "done" ? `Done ${mediumDay(a.doneOn)}` : "Done today";
  if (a.duePhrase) return `Due: ${a.duePhrase}`;
  if (!a.dueOn) return "";
  return a.dueOn < today ? `Was due ${mediumDay(a.dueOn)}` : `Due ${mediumDay(a.dueOn)}`;
}

/** Actions by when they are due, each with a status that saves as soon as it changes. `today` comes from the server. */
export function ActionList({ actions, today, show }: { actions: PlanAction[]; today: string; show: "open" | "done" }) {
  const { statusOf: current, setStatus: save, message } = useActionStatuses(actions);
  const statusOf = (a: PlanAction) => current({ key: keyOf(a), status: a.status });
  const setStatus = (a: PlanAction, status: ActionStatus) =>
    save({ key: keyOf(a), title: nameOf(a), status: a.status }, status, () => setActionStatusAction(a.source.kind, a.source.id, a.id, status));

  const counts: Record<DueGroup, number> = { overdue: 0, soon: 0, later: 0, "no-date": 0, done: 0 };
  for (const a of actions) counts[dueGroup({ dueOn: a.dueOn, status: statusOf(a) }, today)]++;

  return (
    <div className="space-y-8">
      <dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:flex sm:flex-wrap" data-testid="action-counts">
        {[
          ["Overdue", counts.overdue],
          [`Due in ${DUE_SOON_DAYS} days`, counts.soon],
          ["Later or no date", counts.later + counts["no-date"]],
          ["Done", counts.done],
        ].map(([label, n]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className={cn("font-serif text-3xl font-semibold tabular-nums", label === "Overdue" && counts.overdue > 0 && "text-destructive")}>{n}</dd>
          </div>
        ))}
      </dl>
      {/* An action keeps its place until the page is opened again, whatever its new status. */}
      {GROUPS.filter((g) => (g.key === "done") === (show === "done")).map((g) => {
        const items = actions.filter((a) => dueGroup(a, today) === g.key);
        if (!items.length) return null;
        return (
          <section key={g.key} className={cn("space-y-3", items.every((a) => a.aboutStakeholder) && "print:hidden")} aria-labelledby={`group-${g.key}`} data-testid={`actions-${g.key}`}>
            <h2 id={`group-${g.key}`} className="text-xl font-semibold">
              {g.title}
            </h2>
            <ul className="divide-y rounded-xl border bg-card shadow-sm">
              {items.map((a) => {
                const key = keyOf(a);
                const status = statusOf(a);
                const facts = [...who(a), dueText(a, status, today)].filter(Boolean).join(" · ");
                return (
                  <li key={key} className={cn("grid gap-3 p-4 print:break-inside-avoid sm:grid-cols-[1fr_11rem] sm:items-center", a.aboutStakeholder && "print:hidden")}>
                    <div className="min-w-0 space-y-1">
                      <p id={`action-${key}`} className="font-medium break-words">
                        {a.title}
                      </p>
                      <p className="text-sm break-words text-muted-foreground">{facts}</p>
                      <p className="text-sm break-words">
                        {KIND[a.source.kind]}:{" "}
                        <Link href={sourceHref(a.source)} className={cn(linkClass, "scroll-mb-32")}>
                          {a.source.name}
                          <span className="sr-only"> {SOURCE_PAGE[a.source.kind]}</span>
                        </Link>
                      </p>
                      {a.aboutStakeholder ? <p className="text-xs text-muted-foreground">About the sponsor or someone on the stakeholder map. Managers don&rsquo;t see it, and it&rsquo;s left out when you print.</p> : null}
                      {a.source.kind === "team-action" ? (
                        <div className="print:hidden">
                          <ConfirmButton
                            id={`remove-${a.id}`}
                            label="Remove"
                            labelContext={a.title}
                            question="Remove this action? It goes from the manager's list too, and its status is lost."
                            confirmLabel="Remove it"
                            run={() => orOffline(removeAgreedActionAction(a.id), { error: OFFLINE })}
                            doneFocusId="page-heading"
                            doneMessage="Removed."
                          />
                        </div>
                      ) : null}
                    </div>
                    <ActionStatusSelect label={`Status of ${nameOf(a)}, ${a.source.name}`} options={a.comm ? COMM_STATUSES : undefined} value={status} onChange={(next) => setStatus(a, next)} />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <ActionStatusMessage message={message} />
    </div>
  );
}
