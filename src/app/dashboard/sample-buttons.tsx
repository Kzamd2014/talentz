"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { focusFirst } from "@/lib/list-focus";
import { orOffline } from "@/lib/or-offline";
import { addSampleAction, removeSampleAction } from "./assessments/actions";

const OFFLINE = { error: "The connection was lost. Try again." };

function Problem({ text }: { text: string }) {
  return text ? (
    <p role="alert" className="text-sm text-destructive">
      {text}
    </p>
  ) : null;
}

/** For a new organization: add a finished sample survey and open its report. */
export function AddSampleButton() {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <>
      <Button
        variant="outline"
        busy={pending}
        aria-describedby="sample-note"
        onClick={() => {
          setError("");
          start(async () => setError((await orOffline(addSampleAction(), OFFLINE))?.error ?? ""));
        }}
      >
        {pending ? "Making the example…" : "See an example report"}
      </Button>
      <Problem text={error} />
    </>
  );
}

/** Takes the sample away, and the panel this button is in with it. */
export function RemoveSampleButton() {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const removed = useRef(false);
  useEffect(
    () => () => {
      // The button has gone: put keyboard focus on the list's heading.
      if (removed.current) focusFirst("assessments-heading");
    },
    [],
  );
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        variant="outline"
        size="sm"
        busy={pending}
        onClick={() => {
          setError("");
          start(async () => {
            const result = await orOffline<{ error?: string }>(removeSampleAction(), OFFLINE);
            removed.current = !result.error;
            setError(result.error ?? "");
          });
        }}
      >
        {pending ? "Removing…" : "Remove the sample survey"}
      </Button>
      <Problem text={error} />
    </div>
  );
}
