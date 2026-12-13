"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { RevealResult } from "@/app/dashboard/reveal-actions";

const buttonClass =
  "inline-flex min-h-6 items-center text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-disabled:opacity-60";

/**
 * Pseudonymous mode, owners only: a button that asks the server for the real
 * name behind a code, shows it until hidden again, and never keeps it. Each
 * reveal is written to the activity record. Focus moves to the button that
 * replaces the one pressed, and the result is read out.
 */
export function RevealName({ code, reveal }: { code: string; reveal: () => Promise<RevealResult> }) {
  const [shown, setShown] = useState<RevealResult | null>(null);
  const [pending, start] = useTransition();
  const revealRef = useRef<HTMLButtonElement>(null);
  const hideRef = useRef<HTMLButtonElement>(null);
  // Only move focus after the owner pressed something, never on first render.
  const pressed = useRef(false);
  const revealed = shown && !("error" in shown) ? shown : null;

  useEffect(() => {
    if (!pressed.current) return;
    (revealed ? hideRef : revealRef).current?.focus();
  }, [revealed]);

  const status = pending ? "Revealing…" : shown ? ("error" in shown ? shown.error : `${code} is ${shown.name}.`) : "";

  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      {revealed ? (
        <>
          <span data-testid="revealed-name" id={`revealed-${code}`}>
            {revealed.name}
            {revealed.email ? <span className="break-all text-muted-foreground"> ({revealed.email})</span> : null}
          </span>
          <button
            ref={hideRef}
            type="button"
            className={buttonClass}
            onClick={() => {
              pressed.current = true;
              setShown(null);
            }}
          >
            Hide<span className="sr-only"> the name behind {code}</span>
          </button>
        </>
      ) : (
        <button
          ref={revealRef}
          type="button"
          className={buttonClass}
          aria-disabled={pending || undefined}
          onClick={() => {
            if (pending) return;
            pressed.current = true;
            start(async () => setShown(await reveal()));
          }}
        >
          Reveal name<span className="sr-only"> behind {code}</span>
        </button>
      )}
      <span role="status" className={shown && "error" in shown ? "text-sm text-destructive" : "sr-only"}>
        {status}
      </span>
    </span>
  );
}
