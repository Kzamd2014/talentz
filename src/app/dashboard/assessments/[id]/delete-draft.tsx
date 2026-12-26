"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { orOffline } from "@/lib/or-offline";
import { deleteDraftAction } from "../actions";

/** Delete a draft made by mistake. Asks first, because it can't be undone. */
export function DeleteDraft({ assessmentId, people, codes = 0 }: { assessmentId: string; people: number; codes?: number }) {
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const keep = useRef<HTMLButtonElement>(null);
  const ask = useRef<HTMLButtonElement>(null);
  const asked = useRef(false);
  // The buttons swap places: keep keyboard focus on the one that took over.
  useEffect(() => {
    if (confirming) keep.current?.focus();
    else if (asked.current) ask.current?.focus();
    asked.current = confirming;
  }, [confirming]);

  return (
    <section aria-labelledby="delete-draft-heading" className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
      <h2 id="delete-draft-heading" className="text-xl font-semibold">
        Delete this draft
      </h2>
      <p id="delete-draft-note" className="max-w-2xl text-sm text-muted-foreground">
        Made it by mistake? Its questions{people ? ` and the ${people === 1 ? "person" : `${people.toLocaleString("en")} people`} on its list` : ""} are
        deleted for good.{codes ? " Access codes you have printed for it will stop working." : ""} Once it is open, it can be closed but not deleted.
      </p>
      <div className="flex flex-wrap gap-3">
        {confirming ? (
          <>
            <Button
              variant="destructive"
              busy={pending}
              aria-describedby="delete-draft-note"
              onClick={() => {
                // Emptied first, so the same message is announced again if a second try fails too.
                setError("");
                start(async () => {
                  const result = await orOffline(deleteDraftAction(assessmentId), { error: "The connection was lost. Try again." });
                  if (result?.error) setError(result.error);
                });
              }}
            >
              Yes, delete the draft
            </Button>
            <Button
              ref={keep}
              variant="outline"
              busy={pending}
              onClick={() => {
                setError("");
                setConfirming(false);
              }}
            >
              Keep it
            </Button>
          </>
        ) : (
          <Button ref={ask} variant="outline" onClick={() => setConfirming(true)}>
            Delete draft
          </Button>
        )}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}
