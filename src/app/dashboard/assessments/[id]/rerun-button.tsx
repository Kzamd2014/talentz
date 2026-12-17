"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { rerunAction } from "./rerun-actions";

export function RerunButton({
  assessmentId,
  round,
  changeName,
  feedback360 = false,
}: {
  assessmentId: string;
  round: number;
  /** The change this assessment belongs to, if any: the new round joins its timeline. */
  changeName?: string;
  /** A 360: the same person, with the raters carried over to edit. */
  feedback360?: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <section aria-labelledby="rerun-heading" className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
      <h2 id="rerun-heading" className="font-semibold">
        Run it again
      </h2>
      <p className="text-sm text-muted-foreground">
        {feedback360
          ? `Start round ${round + 1} for the same person with the same statements, usually 6 to 12 months on. The raters are carried over, not sent, so you can edit them first. Answers aren't copied. Its report will show the change since this round.`
          : changeName
          ? `Start the next round for ${changeName} with the same questions and targets. It joins the change's timeline, where you can label it (for example "After go-live"). People, links and answers aren't copied.`
          : `Start round ${round + 1} with the same questions and targets, to measure change. People, links and answers aren't copied. Its report will show the change since this round.`}
      </p>
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await rerunAction(assessmentId);
            if (result?.error) setError(result.error);
          })
        }
      >
        {pending ? "Creating…" : changeName ? "Start the next round for this change" : `Start round ${round + 1}`}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}
