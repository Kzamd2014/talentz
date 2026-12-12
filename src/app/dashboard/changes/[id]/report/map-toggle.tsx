"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { setReportMapAction } from "./actions";

/** Puts the private stakeholder map into the report, or takes it out. */
export function MapToggle({ changeId, on }: { changeId: string; on: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        // aria-disabled rather than disabled, so focus stays on the button while it saves.
        aria-disabled={pending}
        onClick={() => {
          if (pending) return;
          start(async () => {
            const result = await setReportMapAction(changeId, !on);
            if (result?.error) setError(result.error);
          });
        }}
      >
        {pending ? "Saving…" : on ? "Leave the map out of the report" : "Include the map in the report"}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
