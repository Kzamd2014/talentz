"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { ImpactChoice } from "./share-actions";
import { draftImpactSummaryAction as draftImpactSummary } from "./summary-actions";

/** "Write a summary": an optional AI summary of what moved, to read and adapt. Nothing is saved. Shown only when AI is set up. */
export function ImpactSummaryDraft({ choice }: { choice: ImpactChoice }) {
  const [state, setState] = useState<Awaited<ReturnType<typeof draftImpactSummary>>>({});
  const [announcement, setAnnouncement] = useState("");
  const [pending, start] = useTransition();
  const run = () =>
    !pending &&
    start(async () => {
      const next = await draftImpactSummary(choice);
      setState(next);
      // Cleared first, so a second draft is read out too.
      setAnnouncement("");
      setTimeout(() => setAnnouncement(next.error ?? (next.notice ? `${next.notice} Summary written below.` : "Summary written below.")), 50);
    });
  return (
    <section aria-labelledby="impact-summary-heading" className="space-y-3 rounded-xl border bg-card p-5 shadow-sm print:border-0 print:p-0 print:shadow-none">
      <h2 id="impact-summary-heading" className="text-xl font-semibold">
        Summary
      </h2>
      <p className="text-sm text-muted-foreground print:hidden">
        A few sentences on what moved, written by your AI provider from the figures below. It never gets names, comments, 360 cohorts or
        talent reviews, and isn&apos;t saved.
      </p>
      <Button type="button" variant="outline" aria-disabled={pending || undefined} onClick={run} className="print:hidden">
        {pending ? "Writing…" : state.paragraphs ? "Write it again" : "Write a summary"}
      </Button>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <div className="space-y-2" data-testid="impact-summary">
        {state.error ? <p className="text-destructive">{state.error}</p> : null}
        {state.notice ? <p className="text-sm text-muted-foreground">{state.notice}</p> : null}
        {state.paragraphs ? (
          <>
            <p className="text-xs text-muted-foreground">
              {state.source === "ai" ? "Written by your AI provider. Check it before you use it." : "Written by Talentz from the figures."}
            </p>
            {state.paragraphs.map((p, i) => (
              <p key={i} className="max-w-prose">
                {p}
              </p>
            ))}
          </>
        ) : null}
      </div>
    </section>
  );
}
