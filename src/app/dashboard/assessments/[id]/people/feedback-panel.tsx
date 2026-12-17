"use client";

import { useEffect, useRef, useState, useTransition } from "react";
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

/**
 * Approve or decline the raters the person suggested. A decided row leaves the
 * list when the page refreshes, so the outcome is said in a status line that
 * stays, and focus moves there rather than to the top of the page.
 */
export function SuggestionList({
  assessmentId,
  label,
  suggestions,
}: {
  assessmentId: string;
  label: string;
  suggestions: { id: string; email: string; group: RaterGroup; known: boolean }[];
}) {
  const [status, setStatus] = useState<{ text: string; error: boolean; n: number }>({ text: "", error: false, n: 0 });
  const statusRef = useRef<HTMLParagraphElement>(null);
  const handled = useRef(0);
  useEffect(() => {
    if (status.n && status.n !== handled.current) {
      handled.current = status.n;
      statusRef.current?.focus();
    }
  }, [status]);
  const [pending, start] = useTransition();
  const decide = (id: string, email: string, approve: boolean) =>
    !pending &&
    start(async () => {
      const result = await decideSuggestionAction(assessmentId, id, approve);
      setStatus((s) => ({ text: `${email}: ${result.error ?? result.message ?? ""}`, error: Boolean(result.error), n: s.n + 1 }));
    });
  return (
    <div className="space-y-2">
      {suggestions.length ? (
        <>
          <h3 className="text-sm font-semibold">Suggested by {label}</h3>
          {suggestions.some((s) => !s.known) ? (
            <p className="text-sm text-muted-foreground">
              Check any address that isn&apos;t on your people list before you approve it. Someone who could answer as
              several raters could work out the others&apos; answers.
            </p>
          ) : null}
          <ul className="divide-y rounded-lg border" data-testid="rater-suggestions">
            {suggestions.map(({ id, email, group, known }) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <span>
                  {email} <span className="text-muted-foreground">· {RATER_GROUP_LABELS[group]}</span>
                  {known ? null : <span className="font-medium"> · Not on your people list</span>}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" onClick={() => decide(id, email, true)} aria-disabled={pending || undefined}>
                    Approve<span className="sr-only"> {email}</span>
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => decide(id, email, false)} aria-disabled={pending || undefined}>
                    Decline<span className="sr-only"> {email}</span>
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p
        ref={statusRef}
        tabIndex={-1}
        role="status"
        data-testid="suggestion-status"
        className={status.error ? "text-sm text-destructive outline-none focus-visible:outline-2 focus-visible:outline-ring" : "text-sm outline-none focus-visible:outline-2 focus-visible:outline-ring"}
      >
        {status.text}
      </p>
    </div>
  );
}
