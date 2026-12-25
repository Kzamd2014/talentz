"use client";

import { selectClass } from "@/components/plan-fields";
import { useMounted } from "@/components/report/use-mounted";
import { ACTION_STATUS_LABELS, ACTION_STATUSES, type ActionStatus } from "@/lib/dev-plans/validate";
import { cn } from "@/lib/utils";

/** The status menu for one action. The bottom margin keeps it clear of the saved message when it gets focus. */
export function ActionStatusSelect({ label, value, onChange, className }: { label: string; value: ActionStatus; onChange: (status: ActionStatus) => void; className?: string }) {
  const mounted = useMounted();
  return (
    <select aria-label={label} className={cn(selectClass, "scroll-mb-32", className)} disabled={!mounted} value={value} onChange={(e) => onChange(e.target.value as ActionStatus)}>
      {ACTION_STATUSES.map((s) => (
        <option key={s} value={s}>
          {ACTION_STATUS_LABELS[s]}
        </option>
      ))}
    </select>
  );
}

/** Says what was saved, or what wasn't. Stays in view at the bottom of the screen. */
export function ActionStatusMessage({ message }: { message: { error: boolean; text: string } }) {
  return (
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
  );
}
