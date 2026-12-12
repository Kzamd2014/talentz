"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { deleteStakeholderAction } from "./actions";

/** Delete needs a second press, so it can't happen by accident. */
export function DeleteStakeholderButton({ changeId, stakeholderId, name }: { changeId: string; stakeholderId: string; name: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const keepRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const asked = useRef(false);
  // Keep the keyboard in place as the buttons swap.
  useEffect(() => {
    if (confirming) keepRef.current?.focus();
    else if (asked.current) deleteRef.current?.focus();
    asked.current = asked.current || confirming;
  }, [confirming]);
  return (
    <div className="flex flex-wrap items-center gap-3">
      {confirming ? (
        <>
          <p id="remove-question" className="w-full text-sm font-medium">
            Take {name} off the map? Their earlier places on the map are deleted too.
          </p>
          <Button
            variant="destructive"
            aria-describedby="remove-question"
            className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const result = await deleteStakeholderAction(changeId, stakeholderId);
                if (result?.error) setError(result.error);
              })
            }
          >
            Yes, remove them
          </Button>
          <Button ref={keepRef} variant="outline" aria-describedby="remove-question" onClick={() => setConfirming(false)}>
            Keep them
          </Button>
        </>
      ) : (
        <Button ref={deleteRef} variant="outline" onClick={() => setConfirming(true)}>
          Remove from the map
        </Button>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
