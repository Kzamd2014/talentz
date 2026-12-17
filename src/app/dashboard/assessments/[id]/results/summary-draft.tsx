"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { draft360SummaryAction, type SummaryDraftState } from "../feedback-actions";

/** "Draft a summary": a plain-language summary to read and adapt. Nothing is saved. */
export function SummaryDraft({ assessmentId }: { assessmentId: string }) {
  const [state, setState] = useState<SummaryDraftState>({});
  const [announcement, setAnnouncement] = useState("");
  const [pending, start] = useTransition();
  const run = () =>
    !pending &&
    start(async () => {
      const next = await draft360SummaryAction(assessmentId);
      setState(next);
      // A short line for screen readers, cleared first so a second draft is read out too.
      setAnnouncement("");
      setTimeout(() => setAnnouncement(next.error ?? (next.notice ? `${next.notice} Summary drafted below.` : "Summary drafted below.")), 50);
    });
  return (
    <section aria-labelledby="summary-draft-heading" className="space-y-3 rounded-xl border bg-card p-5 shadow-sm print:hidden">
      <h2 id="summary-draft-heading" className="font-semibold">
        Summary in plain words
      </h2>
      <p className="text-sm text-muted-foreground">
        A short draft to help you talk the report through. It uses only the report&apos;s figures and theme names below, never comments or names, and isn&apos;t
        saved.
      </p>
      <Button
        type="button"
        variant="outline"
        aria-disabled={pending || undefined}
        onClick={run}
      >
        {pending ? "Drafting…" : state.paragraphs ? "Draft it again" : "Draft a summary"}
      </Button>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <div className="space-y-2 text-sm" data-testid="summary-draft">
        {state.error ? <p className="text-destructive">{state.error}</p> : null}
        {state.notice ? <p className="text-muted-foreground">{state.notice}</p> : null}
        {state.paragraphs ? (
          <>
            <p className="text-xs text-muted-foreground">{state.source === "ai" ? "Drafted by your AI provider. Check it before you use it." : "Written by Talentz from the figures."}</p>
            {state.paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </>
        ) : null}
      </div>
    </section>
  );
}
