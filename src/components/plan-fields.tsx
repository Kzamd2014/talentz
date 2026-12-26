"use client";

import { useMounted } from "@/components/report/use-mounted";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ACTION_STATUS_LABELS, ACTION_STATUSES, type ActionStatus } from "@/lib/dev-plans/validate";
import { plainDay } from "@/lib/tasks/file";

export const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-base md:text-sm shadow-xs focus-visible:outline-hidden focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring";

/** A new action's id, unique in its plan. Call it from an event, not while drawing. */
export const newActionId = (key: number) => `n${Date.now().toString(36)}-${key}`;

/** The due date and status of one action in a plan editor. */
export function PlanTrackingFields({
  id,
  due,
  status,
  onDue,
  onStatus,
}: {
  id: number;
  due: string;
  status: ActionStatus;
  onDue: (due: string) => void;
  onStatus: (status: ActionStatus) => void;
}) {
  const mounted = useMounted();
  const day = plainDay(due);
  // Plans saved before due dates were dates may hold a phrase.
  const phrase = due && !day ? due : "";
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={`due-${id}`}>Due date (optional)</Label>
        <Input id={`due-${id}`} type="date" disabled={!mounted} value={day ?? ""} aria-describedby={phrase ? `due-hint-${id}` : undefined} onChange={(e) => onDue(e.target.value || phrase)} />
        {phrase ? (
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <p id={`due-hint-${id}`}>Saved as &ldquo;{phrase}&rdquo;. Pick a date to replace it.</p>
            <Button
              type="button"
              variant="link"
              className="h-6 px-0 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              aria-label={`Clear “${phrase}”`}
              onClick={() => {
                document.getElementById(`due-${id}`)?.focus();
                onDue("");
              }}
            >
              Clear
            </Button>
          </div>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`status-${id}`}>Status</Label>
        <select id={`status-${id}`} className={selectClass} value={status} onChange={(e) => onStatus(e.target.value as ActionStatus)}>
          {ACTION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {ACTION_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
