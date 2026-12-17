"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { RATER_GROUP_LABELS, type RaterGroup } from "@/lib/feedback/groups";
import { decideSuggestionAction, sendSubjectLinkAction, type SubjectLinkState } from "../feedback-actions";

/** Send the person the link to their own 360 page. */
export function SubjectLinkButtons({ assessmentId, demo }: { assessmentId: string; demo: boolean }) {
  const [state, setState] = useState<SubjectLinkState>({});
  const [pending, start] = useTransition();
  const run = (how: "email" | "copy") => !pending && start(async () => setState(await sendSubjectLinkAction(assessmentId, how)));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {demo ? null : (
          <Button type="button" onClick={() => run("email")} aria-disabled={pending || undefined}>
            Email them their link
          </Button>
        )}
        <Button type="button" variant="outline" onClick={() => run("copy")} aria-disabled={pending || undefined}>
          Copy a link
        </Button>
      </div>
      <p id="subject-link-status" role="status" className="text-sm" data-testid="subject-link-status">
        {state.error ? <span className="text-destructive">{state.error}</span> : (state.message ?? "")}
      </p>
      {state.url ? (
        <code className="block break-all rounded bg-muted p-2 text-sm" data-testid="subject-link-url">
          {state.url}
        </code>
      ) : null}
    </div>
  );
}

/** Approve or decline the raters the person suggested. */
export function SuggestionRow({ assessmentId, id, email, group }: { assessmentId: string; id: string; email: string; group: RaterGroup }) {
  const [state, setState] = useState<{ error?: string; message?: string }>({});
  const [pending, start] = useTransition();
  const decide = (approve: boolean) => !pending && start(async () => setState(await decideSuggestionAction(assessmentId, id, approve)));
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
      <span>
        {email} <span className="text-muted-foreground">· {RATER_GROUP_LABELS[group]}</span>
      </span>
      {state.message ? (
        <span role="status">{state.message}</span>
      ) : (
        <span className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" onClick={() => decide(true)} aria-disabled={pending || undefined}>
            Approve<span className="sr-only"> {email}</span>
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => decide(false)} aria-disabled={pending || undefined}>
            Decline<span className="sr-only"> {email}</span>
          </Button>
          {state.error ? (
            <span role="status" className="text-destructive">
              {state.error}
            </span>
          ) : null}
        </span>
      )}
    </li>
  );
}
