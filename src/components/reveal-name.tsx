"use client";

import { useState, useTransition } from "react";
import type { RevealResult } from "@/app/dashboard/reveal-actions";

const buttonClass =
  "text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-disabled:opacity-60";

/**
 * Pseudonymous mode, owners only: a button that asks the server for the real
 * name behind a code, shows it until hidden again, and never keeps it. Each
 * reveal is written to the activity record.
 */
export function RevealName({ code, reveal }: { code: string; reveal: () => Promise<RevealResult> }) {
  const [shown, setShown] = useState<RevealResult | null>(null);
  const [pending, start] = useTransition();
  if (shown && !("error" in shown)) {
    return (
      <span className="inline-flex flex-wrap items-baseline gap-x-2" data-testid="revealed-name">
        <span>
          {shown.name}
          {shown.email ? <span className="break-all text-muted-foreground"> ({shown.email})</span> : null}
        </span>
        <button type="button" className={buttonClass} onClick={() => setShown(null)}>
          Hide<span className="sr-only"> the name behind {code}</span>
        </button>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <button
        type="button"
        className={buttonClass}
        aria-disabled={pending || undefined}
        onClick={() => {
          if (pending) return;
          start(async () => setShown(await reveal()));
        }}
      >
        {pending ? "Revealing…" : "Reveal name"}
        <span className="sr-only"> behind {code}</span>
      </button>
      <span role="status" className="text-sm text-destructive">
        {shown && "error" in shown ? shown.error : ""}
      </span>
    </span>
  );
}
