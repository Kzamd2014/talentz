"use client";

import { useActionState } from "react";
import { described, FieldError, selectClass, useFormFocus } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createReviewAction, type CreateReviewState } from "../actions";

export function NewReviewForm({
  teams,
  closed,
  today,
}: {
  teams: { id: string; label: string }[];
  closed: { id: string; name: string }[];
  today: string;
}) {
  const [state, formAction, pending] = useActionState<CreateReviewState, FormData>(createReviewAction, {});
  useFormFocus(state, ["name", "reviewOn", "teams", "from"], "review", { teams: "review-teams-legend" });
  const name = { id: "review-name", error: state.fieldErrors?.name };
  const date = { id: "review-reviewOn", error: state.fieldErrors?.reviewOn };
  const teamField = { id: "review-teams", error: state.fieldErrors?.teams };
  const from = { id: "review-from", error: state.fieldErrors?.from, hint: "Copies the agreed placements, not notes, so you can show who moved." };
  return (
    <form action={formAction} className="max-w-xl space-y-5" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor={name.id}>Review name</Label>
        <Input id={name.id} name="name" maxLength={120} {...described(name)} />
        <FieldError {...name} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={date.id}>Date</Label>
        <Input id={date.id} name="reviewOn" type="date" defaultValue={today} className="w-48" {...described(date)} />
        <FieldError {...date} />
      </div>
      <fieldset className="space-y-2" {...described(teamField)}>
        <legend id="review-teams-legend" tabIndex={-1} className="text-sm font-medium outline-none focus-visible:outline-2 focus-visible:outline-ring">
          Teams it covers
        </legend>
        <ul className="space-y-1 rounded-md border p-3">
          {teams.map((t) => (
            <li key={t.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" id={`review-team-${t.id}`} name="teams" value={t.id} className="size-4" />
              <label htmlFor={`review-team-${t.id}`}>{t.label}</label>
            </li>
          ))}
        </ul>
        <FieldError {...teamField} />
      </fieldset>
      {closed.length ? (
        <div className="space-y-1.5">
          <Label htmlFor={from.id}>Start from</Label>
          <select id={from.id} name="from" defaultValue={closed[0].id} className={selectClass} {...described(from)}>
            {closed.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
            <option value="">Start fresh</option>
          </select>
          <p id={`${from.id}-hint`} className="text-sm text-muted-foreground">
            {from.hint}
          </p>
          <FieldError {...from} />
        </div>
      ) : null}
      <Button type="submit" aria-disabled={pending || undefined}>
        {pending ? "Opening…" : "Open the review"}
      </Button>
      <p id="review-status" role="status" tabIndex={-1} className="text-sm outline-none focus-visible:outline-2 focus-visible:outline-ring">
        {state.error ? <span className="text-destructive">{state.error}</span> : null}
      </p>
    </form>
  );
}
