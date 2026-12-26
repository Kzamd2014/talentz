"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { addPeopleAction, type AddPeopleState } from "../invite-actions";

/** The most lines listed after adding people. */
const SHOW = 50;

export function AddPeopleForm({
  assessmentId,
  raters = false,
  groups = true,
  next,
}: {
  assessmentId: string;
  raters?: boolean;
  /** Whether people can have a group. Not in an ongoing survey. */
  groups?: boolean;
  /** What to do once people are added. Leave out when nothing is left to do. */
  next?: string;
}) {
  const [state, formAction, pending] = useActionState<AddPeopleState, FormData>(
    addPeopleAction.bind(null, assessmentId),
    {},
  );

  const problems = [...(state.invalid ?? []), ...(state.duplicates ?? [])].sort((a, b) => a.line - b.line);

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="pasted">{raters ? "Paste raters' email addresses" : "Paste email addresses"}</Label>
        <Textarea
          id="pasted"
          name="pasted"
          rows={5}
          // Safari sizes the box by its text alone, which would cut off the example.
          className="min-h-32"
          aria-describedby="pasted-help"
          placeholder={
            raters
              ? "sam@example.com, Manager\nkim@example.com, Peer\nlee@example.com, Direct report\nash@example.com, Other"
              : !groups
              ? "kim@example.com\nlee@example.com"
              : "kim@example.com, Sales\nlee@example.com, Operations\nsam@example.com"
          }
        />
        <p id="pasted-help" className="text-sm text-muted-foreground">
          {raters
            ? "One person per line, then a comma and how they work with the person: Manager, Peer, Direct report or Other."
            : !groups
            ? "One person per line. For someone who is leaving, use an address they can still open after their last day."
            : "One person per line. Add a comma and a group name if you want results broken down by group."}
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="csv">Or upload a CSV file</Label>
        <input
          id="csv"
          name="csv"
          type="file"
          accept=".csv,text/csv,text/plain"
          aria-describedby="csv-help"
          className="block w-full min-w-0 text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-sm"
        />
        <p id="csv-help" className="text-sm text-muted-foreground">
          {raters ? "Columns: email, then the group. A header row is fine." : !groups ? "One column of email addresses. A header row is fine." : "Columns: email, then an optional group. A header row is fine."}
        </p>
      </div>
      <Button type="submit" busy={pending}>
        {pending ? "Adding…" : "Add people"}
      </Button>

      <div aria-live="polite" className="space-y-2 text-sm">
        {state.error ? (
          <p role="alert" className="text-destructive">
            {state.error}
          </p>
        ) : null}
        {state.ok ? (
          <p data-testid="add-summary">
            Added {state.added?.toLocaleString("en")} {state.added === 1 ? "person" : "people"}.
            {state.refused?.length ? ` ${state.refused.length.toLocaleString("en")} not added; see below.` : ""}
            {state.alreadyInvited?.length ? ` ${state.alreadyInvited.length.toLocaleString("en")} already invited, skipped.` : ""}
            {problems.length ? ` ${problems.length.toLocaleString("en")} ${problems.length === 1 ? "row" : "rows"} skipped; see below.` : ""}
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
        {state.tooMany ? (
          <p className="text-destructive">Only the first 20,000 people were added. Add the rest in another batch.</p>
        ) : null}
      </div>
      {/* Outside the announced part, so long lists aren't read out in one go. */}
      <div className="space-y-2 text-sm">
        {state.ok && problems.length ? (
          <ul className="list-disc space-y-1 pl-5" data-testid="add-problems">
            {problems.slice(0, SHOW).map((p) => (
              <li key={`${p.line}-${p.text}`}>
                Line {p.line} ({p.text}): {p.reason}
              </li>
            ))}
            {problems.length > SHOW ? <li>and {(problems.length - SHOW).toLocaleString("en")} more</li> : null}
          </ul>
        ) : null}
        {state.ok && state.refused?.length ? (
          <ul className="list-disc space-y-1 pl-5" data-testid="add-refused">
            {state.refused.slice(0, SHOW).map((r) => (
              <li key={r.email}>
                Not added: {r.email}: {r.reason}
              </li>
            ))}
            {state.refused.length > SHOW ? <li>and {(state.refused.length - SHOW).toLocaleString("en")} more</li> : null}
          </ul>
        ) : null}
        {state.ok && state.alreadyInvited?.length ? (
          <p className="text-muted-foreground">
            Already invited: {state.alreadyInvited.slice(0, SHOW).join(", ")}
            {state.alreadyInvited.length > SHOW ? ` and ${(state.alreadyInvited.length - SHOW).toLocaleString("en")} more` : ""}
          </p>
        ) : null}
      </div>
    </form>
  );
}
