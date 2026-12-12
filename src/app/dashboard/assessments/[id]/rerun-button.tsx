"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { rerunAction } from "./rerun-actions";

export function RerunButton({
  assessmentId,
  round,
  changeName,
}: {
  assessmentId: string;
  round: number;
  /** The change this assessment belongs to, if any: the new round joins its timeline. */
  changeName?: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <section aria-labelledby="rerun-heading" className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
      <h2 id="rerun-heading" className="font-semibold">
        Run it again
      </h2>
      <p className="text-sm text-muted-foreground">
        {changeName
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
