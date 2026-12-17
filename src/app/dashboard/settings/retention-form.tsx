"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RETENTION_LIMITS, type RetentionField, type RetentionSettings } from "@/lib/privacy/retention";
import { type RetentionState, saveRetentionAction } from "./actions";

const FIELDS: { key: RetentionField; label: string; unit: string; hint: string }[] = [
  {
    key: "inviteDays",
    label: "Survey email addresses and private links",
    unit: "days after a survey closes",
    hint: "Results and response counts stay. A survey can't be reopened after this.",
  },
  {
    key: "commentMonths",
    label: "Word-for-word comments",
    unit: "months after a survey closes",
    hint: "Comment themes, their counts and all scores stay.",
  },
  {
    key: "planMonths",
    label: "Closed development plans",
    unit: "months after a plan is closed",
    hint: "Each plan is deleted with its goals and actions.",
  },
  {
    key: "reviewMonths",
    label: "Closed talent reviews",
    unit: "months after a review is closed",
    hint: "Each review is deleted with its placements and notes.",
  },
];

export function RetentionForm({ settings }: { settings: RetentionSettings }) {
  const [state, formAction, pending] = useActionState<RetentionState, FormData>(saveRetentionAction, {});
  const shown = state.values ?? { inviteDays: String(settings.inviteDays), commentMonths: String(settings.commentMonths), planMonths: String(settings.planMonths), reviewMonths: String(settings.reviewMonths) };
  const handled = useRef<object | null>(null);
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    const first = FIELDS.find((f) => state.fieldErrors?.[f.key]);
    if (first) document.getElementById(`retention-${first.key}`)?.focus();
    else if (state.error) document.getElementById("retention-status")?.focus();
  }, [state]);
  return (
    <div className="space-y-3">
      <form action={formAction} className="space-y-4" noValidate>
        {FIELDS.map((f) => {
          const id = `retention-${f.key}`;
          const error = state.fieldErrors?.[f.key];
          const { min, max } = RETENTION_LIMITS[f.key];
          return (
            <div key={f.key} className="space-y-1.5">
              <Label htmlFor={id}>{f.label}</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  key={`${id}-${JSON.stringify(state.values ?? null)}`}
                  id={id}
                  name={f.key}
                  inputMode="numeric"
                  className="w-24"
                  defaultValue={shown[f.key]}
                  aria-describedby={[`${id}-unit`, `${id}-hint`, error ? `${id}-error` : ""].filter(Boolean).join(" ")}
                  aria-invalid={error ? true : undefined}
                />
                <span id={`${id}-unit`} className="text-sm">
                  {f.unit} ({min} to {max})
                </span>
              </div>
              <p id={`${id}-hint`} className="text-xs text-muted-foreground">
                {f.hint}
              </p>
              {error ? (
                <p id={`${id}-error`} className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
            </div>
          );
        })}
        {/* Not disabled while saving: a disabled button drops keyboard focus. */}
        <Button type="submit" aria-disabled={pending || undefined}>
          {pending ? "Saving…" : "Save how long data is kept"}
        </Button>
      </form>
      <p id="retention-status" role="status" tabIndex={-1} className="text-sm outline-none focus-visible:outline-2 focus-visible:outline-ring" data-testid="retention-status">
        {state.error ? <span className="text-destructive">{state.error}</span> : (state.message ?? "")}
      </p>
    </div>
  );
}
