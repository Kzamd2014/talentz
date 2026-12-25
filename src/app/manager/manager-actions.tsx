"use client";

import Link from "next/link";
import { ActionStatusMessage, ActionStatusSelect } from "@/components/action-status";
import { useActionStatuses } from "@/components/use-action-statuses";
import type { ManagerAction } from "@/lib/data/team-changes";
import type { ActionStatus } from "@/lib/dev-plans/validate";
import { dueWords, mediumDay } from "@/lib/plan/progress";
import { plainDay } from "@/lib/tasks/file";
import { ConfirmButton } from "../dashboard/plans/plan-forms";
import { OFFLINE, orOffline } from "@/lib/or-offline";
import { removeTeamActionAction, setManagerActionStatusAction, setTeamActionStatusAction } from "./actions";

type ChangeAction = ManagerAction & { change: { id: string; name: string } };
/** Agreed with a team after a survey, in their talk guide. */
export type AgreedWithTeam = Pick<ManagerAction, "id" | "title" | "due" | "status" | "doneOn"> & { agreed: { surveyId: string; survey: string; teamId: string; team: string; hasGuide: boolean } };
type Action = ChangeAction | AgreedWithTeam;

/** Where an action came from, and how its status is saved. */
const sourceOf = (a: Action) =>
  "agreed" in a
    ? { key: `team-${a.id}`, label: `Agreed with ${a.agreed.team}`, name: a.agreed.survey, href: a.agreed.hasGuide ? `/manager/results/${a.agreed.surveyId}/guide/${a.agreed.teamId}` : null, save: (s: ActionStatus) => setTeamActionStatusAction(a.id, s) }
    : { key: `${a.change.id}-${a.id}`, label: "Change", name: a.change.name, href: `/manager/changes/${a.change.id}`, save: (s: ActionStatus) => setManagerActionStatusAction(a.change.id, a.id, s) };

function whenText(a: Action, status: ActionStatus, today: string) {
  if (status === "done") return a.status === "done" && a.doneOn ? `Done ${mediumDay(a.doneOn)}` : "Done today";
  if (!a.due) return "";
  const on = plainDay(a.due);
  return on && on < today ? `Overdue. Was due ${mediumDay(on)}` : `When: ${dueWords(a.due)}`;
}

/** A manager's own actions, each with a status that saves as soon as it changes. A group with no title links each action to where it came from. */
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
                const source = sourceOf(a);
                const item = { key: source.key, title: a.title, status: a.status };
                const status = statusOf(item);
                const when = whenText(a, status, today);
                return (
                  <li key={item.key} className="grid gap-3 p-4 sm:grid-cols-[1fr_11rem] sm:items-center">
                    <div className="min-w-0 space-y-1 break-words">
                      <p className="font-medium">{a.title}</p>
                      {g.title && "detail" in a && a.detail ? <p className="text-sm whitespace-pre-line">{a.detail}</p> : null}
                      {when ? <p className="text-sm text-muted-foreground">{when}</p> : null}
                      {g.title ? null : (
                        <p className="text-sm">
                          {source.label}:{" "}
                          {source.href ? (
                            <Link
                              href={source.href}
                              className="scroll-mb-32 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                            >
                              {source.name}
                            </Link>
                          ) : (
                            source.name
                          )}
                        </p>
                      )}
                      {"agreed" in a ? (
                        <ConfirmButton
                          id={`remove-${a.id}`}
                          label="Remove"
                          labelContext={a.title}
                          question="Remove this action? It goes from everyone's list, and its status is lost."
                          confirmLabel="Remove it"
                          run={() => orOffline(removeTeamActionAction(a.id), { error: OFFLINE })}
                          doneFocusId="page-heading"
                          doneMessage="Removed."
                        />
                      ) : null}
                    </div>
                    <ActionStatusSelect
                      label={`Status of ${a.title}, ${source.name}`}
                      value={status}
                      onChange={(next) => setStatus(item, next, () => source.save(next))}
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
