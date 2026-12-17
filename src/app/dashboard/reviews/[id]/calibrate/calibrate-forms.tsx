"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { selectClass } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type GuideState, moveAction, type MoveState, saveSpreadGuideAction, setSharedViewAction } from "./actions";

type Level = "low" | "medium" | "high";
const LEVELS: { value: Level; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

/** Move one person, with a required reason. Selects and a text box: no dragging needed. */
export function MoveForm({
  reviewId,
  personId,
  person,
  current,
}: {
  reviewId: string;
  personId: string;
  person: string;
  current: { performance: Level | null; potential: Level | null };
}) {
  const [state, formAction, pending] = useActionState<MoveState, FormData>(moveAction.bind(null, reviewId, personId), {});
  const [values, setValues] = useState({ performance: current.performance ?? "", potential: current.potential ?? "", reason: "" });
  const id = `move-${personId}`;
  // Clear the reason after a move (state adjusted during render, not in an effect).
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.message) setValues((v) => ({ ...v, reason: "" }));
  }
  const handled = useRef<object | null>(null);
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    if (state.fieldErrors?.level) document.getElementById(`${id}-performance`)?.focus();
    else if (state.fieldErrors?.reason) document.getElementById(`${id}-reason`)?.focus();
    else if (state.error) document.getElementById(`${id}-status`)?.focus();
  }, [state, id]);
  const reasonError = state.fieldErrors?.reason;
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-[8rem_8rem_1fr_auto] sm:items-end" aria-label={`Move ${person}`} noValidate>
      <div className="space-y-1">
        <Label htmlFor={`${id}-performance`}>
          Performance<span className="sr-only"> for {person}</span>
        </Label>
        <select
          id={`${id}-performance`}
          name="performance"
          value={values.performance}
          onChange={(e) => setValues({ ...values, performance: e.target.value })}
          className={selectClass}
          aria-required="true"
          aria-invalid={state.fieldErrors?.level ? true : undefined}
          aria-describedby={state.fieldErrors?.level ? `${id}-level-error` : undefined}
        >
          <option value="">Not placed</option>
          {LEVELS.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${id}-potential`}>
          Potential<span className="sr-only"> for {person}</span>
        </Label>
        <select
          id={`${id}-potential`}
          name="potential"
          value={values.potential}
          onChange={(e) => setValues({ ...values, potential: e.target.value })}
          className={selectClass}
          aria-required="true"
          aria-invalid={state.fieldErrors?.level ? true : undefined}
          aria-describedby={state.fieldErrors?.level ? `${id}-level-error` : undefined}
        >
          <option value="">Not placed</option>
          {LEVELS.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${id}-reason`}>
          Reason for the move<span className="sr-only"> for {person}</span>
        </Label>
        <Input
          id={`${id}-reason`}
          name="reason"
          value={values.reason}
          onChange={(e) => setValues({ ...values, reason: e.target.value })}
          maxLength={200}
          aria-required="true"
          aria-invalid={reasonError ? true : undefined}
          aria-describedby={reasonError ? `${id}-reason-hint ${id}-reason-error` : `${id}-reason-hint`}
        />
        <p id={`${id}-reason-hint`} className="text-xs text-muted-foreground">
          One line about the work. Don&apos;t name other people.
        </p>
      </div>
      <Button type="submit" variant="outline" aria-disabled={pending || undefined} onClick={(e) => pending && e.preventDefault()}>
        {pending ? "Moving…" : "Move"}
        <span className="sr-only"> {person}</span>
      </Button>
      {state.fieldErrors?.level ? (
        <p id={`${id}-level-error`} className="text-sm text-destructive sm:col-span-4">
          {state.fieldErrors.level}
        </p>
      ) : null}
      {reasonError ? (
        <p id={`${id}-reason-error`} className="text-sm text-destructive sm:col-span-4">
          {reasonError}
        </p>
      ) : null}
      <p id={`${id}-status`} role="status" tabIndex={-1} className="text-sm focus-visible:outline-2 focus-visible:outline-ring sm:col-span-4" data-testid={`${id}-status`}>
        {state.error ? <span className="text-destructive">{state.error}</span> : (state.message ?? "")}
      </p>
    </form>
  );
}

export function SharedViewToggle({ reviewId, on }: { reviewId: string; on: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <div className="space-y-1">
      <p role="status" className="text-sm" data-testid="shared-view-status">
        {on
          ? "Shared view is on: managers of these teams see everyone in the review, with agreed placements only (no notes or proposals from other teams)."
          : "Managers see only their own teams."}
      </p>
      <Button
        variant="outline"
        size="sm"
        aria-disabled={pending || undefined}
        onClick={() =>
          !pending &&
          start(async () => {
            const result = await setSharedViewAction(reviewId, !on);
            setError(result?.error ?? "");
          })
        }
      >
        {pending ? "Saving…" : on ? "Turn off the shared view" : "Turn on the shared view"}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function GuideForm({ reviewId, guide }: { reviewId: string; guide: { low: number; medium: number; high: number } | null }) {
  const [state, formAction, pending] = useActionState<GuideState, FormData>(saveSpreadGuideAction.bind(null, reviewId), {});
  const start = guide ?? { low: 20, medium: 60, high: 20 };
  // Controlled, so a refused guide keeps what was typed (forms reset after each submit).
  const [values, setValues] = useState({ low: String(start.low), medium: String(start.medium), high: String(start.high) });
  // After "Clear the guide", show the default numbers again.
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.message === "Guide cleared.") setValues({ low: "20", medium: "60", high: "20" });
  }
  const error = state.error;
  return (
    <form action={formAction} className="space-y-3" onSubmit={(e) => pending && e.preventDefault()}>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Spread guide: percent of people at each level</legend>
        <p id="guide-hint" className="text-xs text-muted-foreground">
          Three whole numbers that add up to 100.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          {(["low", "medium", "high"] as const).map((l) => (
            <div key={l} className="space-y-1">
              <Label htmlFor={`guide-${l}`}>{l[0].toUpperCase() + l.slice(1)} (%)</Label>
              <Input
                id={`guide-${l}`}
                name={l}
                inputMode="numeric"
                value={values[l]}
                onChange={(e) => setValues({ ...values, [l]: e.target.value })}
                className="w-20"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "guide-hint guide-status" : "guide-hint"}
              />
            </div>
          ))}
          <Button type="submit" variant="outline" aria-disabled={pending || undefined}>
            Save the guide
          </Button>
          {guide ? (
            <Button type="submit" name="clear" value="1" variant="ghost" className="focus-visible:ring-ring">
              Clear the guide
            </Button>
          ) : null}
        </div>
      </fieldset>
      <p id="guide-status" role="status" className="text-sm" data-testid="guide-status">
        {error ? <span className="text-destructive">{error}</span> : (state.message ?? "")}
      </p>
    </form>
  );
}
