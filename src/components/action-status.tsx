"use client";

import { selectClass } from "@/components/plan-fields";
import { useMounted } from "@/components/report/use-mounted";
import type { StatusMessage } from "@/components/use-action-statuses";
import { ACTION_STATUS_LABELS, ACTION_STATUSES, type ActionStatus } from "@/lib/dev-plans/validate";
import { cn } from "@/lib/utils";

/** The status menu for one action. The bottom margin keeps it clear of the saved message when it gets focus. */
export function ActionStatusSelect({ label, value, onChange, options = ACTION_STATUSES, className }: { label: string; value: ActionStatus; onChange: (status: ActionStatus) => void; options?: readonly ActionStatus[]; className?: string }) {
  const mounted = useMounted();
  return (
    <select aria-label={label} className={cn(selectClass, "scroll-mb-32", className)} disabled={!mounted} value={value} onChange={(e) => onChange(e.target.value as ActionStatus)}>
      {options.map((s) => (
        <option key={s} value={s}>
          {ACTION_STATUS_LABELS[s]}
        </option>
      ))}
    </select>
  );
}

/** Says what was saved and what wasn't. Stays in view at the bottom of the screen. */
export function ActionStatusMessage({ message }: { message: StatusMessage }) {
  const errors = Object.entries(message.errors);
  return (
    <div
      role="status"
      data-testid="action-status"
      className={cn(
        "space-y-1 text-sm print:hidden",
        (message.news || errors.length > 0) && "sticky bottom-4 w-fit max-w-[calc(100%-4rem)] rounded-lg border bg-card px-4 py-2 break-words shadow-md",
      )}
    >
      {errors.map(([key, text]) => (
        <p key={key} className="text-destructive">
          {text}
        </p>
      ))}
      {message.news ? <p>{message.news}</p> : null}
    </div>
  );
}
