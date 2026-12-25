"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { selectClass } from "@/components/plan-fields";
import { useMounted } from "@/components/report/use-mounted";
import type { PlanAction } from "@/lib/data/plan-actions";
import { ACTION_STATUS_LABELS, ACTION_STATUSES, type ActionStatus } from "@/lib/dev-plans/validate";
import { OFFLINE, orOffline } from "@/lib/or-offline";
import { type DueGroup, DUE_SOON_DAYS, dueGroup, mediumDay } from "@/lib/plan/progress";
import { cn } from "@/lib/utils";
import { setActionStatusAction } from "./actions";

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const GROUPS: { key: DueGroup; title: string }[] = [
  { key: "overdue", title: "Overdue" },
  { key: "soon", title: `Due in the next ${DUE_SOON_DAYS} days` },
  { key: "later", title: "Due later" },
  { key: "no-date", title: "No due date" },
  { key: "done", title: "Done" },
];
const keyOf = (a: PlanAction) => `${a.source.id}-${a.id}`;
const planHref = (s: PlanAction["source"]) => (s.kind === "action-plan" ? `/dashboard/assessments/${s.id}/plan` : `/dashboard/changes/${s.id}/plan`);

function dueText(a: PlanAction, status: ActionStatus, today: string) {
  if (status === "done") return a.doneOn && a.status === "done" ? `Done ${mediumDay(a.doneOn)}` : "Done today";
  if (a.duePhrase) return `Due: ${a.duePhrase}`;
  if (!a.dueOn) return "";
  return a.dueOn < today ? `Was due ${mediumDay(a.dueOn)}` : `Due ${mediumDay(a.dueOn)}`;
}

/** Actions by when they are due, each with a status that saves as soon as it changes. `today` comes from the server. */
export function ActionList({ actions, today, show }: { actions: PlanAction[]; today: string; show: "open" | "done" }) {
  const mounted = useMounted();
  const [statuses, setStatuses] = useState<Record<string, ActionStatus>>({});
  const [message, setMessage] = useState<{ error: boolean; text: string }>({ error: false, text: "" });
  const [, start] = useTransition();
  // The last status the server took for each action, and its latest request, so a failed save goes back to what is really stored.
  const saved = useRef<Record<string, ActionStatus>>({});
  const requests = useRef<Record<string, number>>({});
  const statusOf = (a: PlanAction) => statuses[keyOf(a)] ?? a.status;

  const counts: Record<DueGroup, number> = { overdue: 0, soon: 0, later: 0, "no-date": 0, done: 0 };
  for (const a of actions) counts[dueGroup({ dueOn: a.dueOn, status: statusOf(a) }, today)]++;

  const setStatus = (a: PlanAction, status: ActionStatus) => {
    const key = keyOf(a);
    const request = (requests.current[key] ?? 0) + 1;
    requests.current[key] = request;
    setStatuses((now) => ({ ...now, [key]: status }));
    setMessage({ error: false, text: "Saving…" });
    start(async () => {
      const result = await orOffline(setActionStatusAction(a.source.kind, a.source.id, a.id, status), { error: OFFLINE });
      if (result.ok) saved.current[key] = status;
      // A newer choice for the same action is on its way, so it has the last word.
      if (requests.current[key] !== request) return;
      if (result.ok) setMessage({ error: false, text: `Saved: ${ACTION_STATUS_LABELS[status].toLowerCase()}.` });
      else {
        setStatuses((now) => ({ ...now, [key]: saved.current[key] ?? a.status }));
        setMessage({ error: true, text: `“${a.title}” wasn't saved. ${result.error ?? "Please try again."}` });
      }
    });
  };

  return (
    <div className="space-y-8">
      <dl className="flex flex-wrap gap-x-8 gap-y-3" data-testid="action-counts">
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
                const facts = [a.owner ? `Owner: ${a.owner}` : "No owner yet", dueText(a, status, today)].filter(Boolean).join(" · ");
                return (
                  <li key={key} className={cn("grid gap-3 p-4 print:break-inside-avoid sm:grid-cols-[1fr_11rem] sm:items-center", a.aboutStakeholder && "print:hidden")}>
                    <div className="min-w-0 space-y-1">
                      <p id={`action-${key}`} className="font-medium break-words">
                        {a.title}
                      </p>
                      <p className="text-sm break-words text-muted-foreground">{facts}</p>
                      <p className="text-sm break-words">
                        {a.source.kind === "action-plan" ? "Survey" : "Change project"}:{" "}
                        <Link href={planHref(a.source)} className={cn(linkClass, "scroll-mb-32")}>
                          {a.source.name}
                          <span className="sr-only"> plan</span>
                        </Link>
                      </p>
                      {a.aboutStakeholder ? <p className="text-xs text-muted-foreground">About someone on the stakeholder map. Managers don&rsquo;t see it, and it&rsquo;s left out when you print.</p> : null}
                    </div>
                    <select
                      aria-label={`Status of ${a.title}, ${a.source.name}`}
                      className={cn(selectClass, "scroll-mb-32")}
                      disabled={!mounted}
                      value={status}
                      onChange={(e) => setStatus(a, e.target.value as ActionStatus)}
                    >
                      {ACTION_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {ACTION_STATUS_LABELS[s]}
                        </option>
                      ))}
                    </select>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <p
        role="status"
        data-testid="action-status"
        className={cn(
          "text-sm print:hidden",
          message.text && "sticky bottom-4 w-fit max-w-full rounded-lg border bg-card px-4 py-2 break-words shadow-md",
          message.error && "text-destructive",
        )}
      >
        {message.text}
      </p>
    </div>
  );
}
