"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ACTION_KIND_LABELS } from "@/lib/dev-plans/validate";
import { nextStepSuggestionsAction, type StepSuggestionsState } from "./actions";

/** Ideas for carrying out a talent review's next step. Read-only: nothing is added to the plan. */
export function NextStepIdeas({ planId, reviewId }: { planId: string; reviewId: string }) {
  const [state, setState] = useState<StepSuggestionsState>({});
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-disabled={pending || undefined}
        onClick={() => !pending && start(async () => setState(await nextStepSuggestionsAction(planId, reviewId)))}
      >
        {pending ? "Thinking…" : "Suggest actions for this step"}
      </Button>
      <div role="status" className="space-y-1 text-sm" data-testid="next-step-ideas">
        {state.error ? <p className="text-destructive">{state.error}</p> : null}
        {state.notice ? <p className="text-muted-foreground">{state.notice}</p> : null}
        {state.actions ? (
          <ul className="list-disc space-y-1 pl-5">
            {state.actions.map((a, i) => (
              <li key={i}>
                {a.text} <span className="text-muted-foreground">({ACTION_KIND_LABELS[a.kind]})</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
