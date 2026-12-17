"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { nextStepAction } from "./actions";

/** Opens the person's development plan with this box's next step ready to edit. */
export function NextStepButton({ reviewId, personId, person, hasPlan }: { reviewId: string; personId: string; person: string; hasPlan: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <span className="print:hidden">
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-auto min-h-6 p-0 focus-visible:ring-ring"
        aria-disabled={pending || undefined}
        onClick={() =>
          !pending &&
          start(async () => {
            const result = await nextStepAction(reviewId, personId);
            setError(result?.error ?? "");
          })
        }
      >
        {pending ? "Opening the plan…" : hasPlan ? "Add next step to plan" : "Start a plan with next step"}
        <span className="sr-only"> for {person}</span>
      </Button>
      {error ? (
        <span role="alert" className="ml-2 text-sm text-destructive">
          {error}
        </span>
      ) : null}
    </span>
  );
}
