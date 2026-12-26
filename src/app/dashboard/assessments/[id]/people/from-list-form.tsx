"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { selectClass } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { addFromPeopleListAction, type AddPeopleState } from "../invite-actions";

type Props = { assessmentId: string; total: number; teams: { id: string; name: string; people: number }[]; next?: string };

const n = (count: number) => `${count.toLocaleString("en")} ${count === 1 ? "person" : "people"}`;

/** Invite a team, or everyone, already on the organization's people list. */
export function FromListForm({ assessmentId, total, teams, next }: Props) {
  const [state, formAction, pending] = useActionState<AddPeopleState, FormData>(addFromPeopleListAction.bind(null, assessmentId), {});
  return (
    <form
      action={formAction}
      // Sent by hand, because React resets a form after its action: the team and the tick box would jump back to "Everyone".
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="space-y-3 rounded-xl border bg-card p-5 shadow-sm"
      data-testid="from-people-list"
    >
      <h3 className="font-medium">From your People list</h3>
      <p id="from-list-help" className="max-w-2xl text-sm text-muted-foreground">
        Copies work emails from{" "}
        <Link href="/dashboard/people" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          People and teams
        </Link>
        . Answers are never linked to anyone on it, and nobody is emailed yet.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 space-y-2 max-sm:w-full sm:w-80">
          <Label htmlFor="from-list-team">Who to add</Label>
          <select id="from-list-team" name="team" className={selectClass} aria-describedby="from-list-help" defaultValue="all">
            <option value="all">Everyone ({n(total)})</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({n(t.people)})
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline" busy={pending}>
          {pending ? "Adding…" : "Add from the list"}
        </Button>
      </div>
      {teams.length ? (
        <label className="flex items-start gap-2 py-1 text-sm">
          <input type="checkbox" name="groups" defaultChecked className="mt-0.5 size-4 accent-primary" />
          <span>Use their team as their group, to see results for each team with at least 5 answers</span>
        </label>
      ) : null}
      <div aria-live="polite" className="text-sm">
        {state.error ? (
          <p role="alert" className="text-destructive">
            {state.error}
          </p>
        ) : null}
        {state.ok ? (
          <p data-testid="from-list-summary">
            Added {n(state.added ?? 0)}.{state.alreadyInvited?.length ? ` ${state.alreadyInvited.length.toLocaleString("en")} already invited, skipped.` : ""}
            {state.tooMany ? " Only the first 20,000 were taken: add the rest team by team." : ""}
          </p>
        ) : null}
        {state.ok && state.added && next ? (
          <p>
            <a
              href="#send-heading"
              className="inline-block py-1 font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {next}
            </a>
          </p>
        ) : null}
      </div>
    </form>
  );
}
