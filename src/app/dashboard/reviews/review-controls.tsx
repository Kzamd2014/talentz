"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/app/dashboard/plans/plan-forms";
import { acceptProposalAction, addJoinersAction, closeReviewAction } from "./actions";

export function AcceptProposal({ reviewId, personId, person }: { reviewId: string; personId: string; person: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  return (
    <div className="space-y-1">
      <Button
        size="sm"
        variant="outline"
        aria-disabled={pending || undefined}
        onClick={() =>
          !pending &&
          start(async () => {
            const result = await acceptProposalAction(reviewId, personId);
            setError(result?.error ?? "");
            setDone(result?.error ? "" : `Placement for ${person} set from the proposal.`);
          })
        }
      >
        {pending ? "Saving…" : "Use this proposal"}
        <span className="sr-only"> for {person}</span>
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {done}
      </p>
    </div>
  );
}

export function AddJoiners({ reviewId }: { reviewId: string }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<{ error?: string; message?: string }>({});
  return (
    <div className="space-y-1">
      <Button
        variant="outline"
        aria-disabled={pending || undefined}
        onClick={() => !pending && start(async () => setState(await addJoinersAction(reviewId)))}
      >
        {pending ? "Checking…" : "Add people who joined these teams"}
      </Button>
      <p role="status" className="text-sm" data-testid="joiners-status">
        {state.error ? <span className="text-destructive">{state.error}</span> : (state.message ?? "")}
      </p>
    </div>
  );
}

export function CloseReview({ reviewId }: { reviewId: string }) {
  return (
    <ConfirmButton
      id="close-review"
      question="Close this review? Placements are locked as a record, and the next review can start from them."
      label="Close the review"
      confirmLabel="Close it"
      pendingLabel="Closing…"
      run={() => closeReviewAction(reviewId)}
      doneFocusId="review-status"
    />
  );
}
