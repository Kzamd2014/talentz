"use client";

import Link from "next/link";
import { ActionStatusMessage, ActionStatusSelect } from "@/components/action-status";
import { useActionStatuses } from "@/components/use-action-statuses";
import type { ManagerAction } from "@/lib/data/team-changes";
import type { ActionStatus } from "@/lib/dev-plans/validate";
import { dueWords, mediumDay } from "@/lib/plan/progress";
import { plainDay } from "@/lib/tasks/file";
import { setManagerActionStatusAction } from "./actions";

type Action = ManagerAction & { change: { id: string; name: string } };

function whenText(a: Action, status: ActionStatus, today: string) {
  if (status === "done") return a.status === "done" && a.doneOn ? `Done ${mediumDay(a.doneOn)}` : "Done today";
  if (!a.due) return "";
  const on = plainDay(a.due);
  return on && on < today ? `Overdue. Was due ${mediumDay(on)}` : `When: ${dueWords(a.due)}`;
}

/** A manager's own change plan actions, each with a status that saves as soon as it changes. A group with no title links each action to its change. */
export function ManagerActions({ groups, today }: { groups: { key: string; title: string | null; actions: Action[] }[]; today: string }) {
  const { statusOf, setStatus, message } = useActionStatuses(groups);
  return (
    <div className="space-y-4">
      {groups.map((g) =>
        g.actions.length ? (
          <div key={g.key} className="space-y-2" data-testid={`manager-stage-${g.key}`}>
            {g.title ? <h3 className="font-semibold">{g.title}</h3> : null}
            <ul className="divide-y rounded-xl border bg-card shadow-sm">
              {g.actions.map((a) => {
                const item = { key: `${a.change.id}-${a.id}`, title: a.title, status: a.status };
                const status = statusOf(item);
                const when = whenText(a, status, today);
                return (
                  <li key={item.key} className="grid gap-3 p-4 sm:grid-cols-[1fr_11rem] sm:items-center">
                    <div className="min-w-0 space-y-1 break-words">
                      <p className="font-medium">{a.title}</p>
                      {g.title && a.detail ? <p className="text-sm whitespace-pre-line">{a.detail}</p> : null}
                      {when ? <p className="text-sm text-muted-foreground">{when}</p> : null}
                      {g.title ? null : (
                        <p className="text-sm">
                          Change:{" "}
                          <Link
                            href={`/manager/changes/${a.change.id}`}
                            className="scroll-mb-32 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                          >
                            {a.change.name}
                          </Link>
                        </p>
                      )}
                    </div>
                    <ActionStatusSelect
                      label={`Status of ${a.title}, ${a.change.name}`}
                      value={status}
                      onChange={(next) => setStatus(item, next, () => setManagerActionStatusAction(a.change.id, a.id, next))}
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null,
      )}
      <ActionStatusMessage message={message} />
    </div>
  );
}
