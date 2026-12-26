"use client";

import { useEffect, useRef } from "react";

export const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-base md:text-sm shadow-xs focus-visible:outline-hidden focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive";

export type Field = { id: string; error?: string; hint?: string };

/** aria props tying a field to its hint and error. */
export function described({ id, error, hint }: Field) {
  const ids = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ");
  return { "aria-invalid": error ? true : undefined, "aria-describedby": ids || undefined };
}

export function FieldError({ id, error }: Field) {
  return error ? (
    <p id={`${id}-error`} className="text-sm text-destructive">
      {error}
    </p>
  ) : null;
}

/** Focus the first field to fix, or the status line on a general error. Once per result. */
export function useFormFocus(
  state: { fieldErrors?: Record<string, string | undefined>; message?: string; error?: string },
  order: string[],
  prefix: string,
  /** Field ids to focus instead of `${prefix}-${field}`, e.g. when another box holds that field's error. */
  focusIds: Record<string, string> = {},
) {
  // Effects run again when a cached page is shown again; only move focus once per result.
  const handled = useRef<object | null>(null);
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    const first = order.find((f) => state.fieldErrors?.[f]);
    if (first) document.getElementById(focusIds[first] ?? `${prefix}-${first}`)?.focus();
    else if (state.error) document.getElementById(`${prefix}-status`)?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
}

/** The status line under a form: read out when it changes. */
export function Status({ id, error, message }: { id: string; error?: string; message?: string }) {
  return (
    <p id={id} role="status" tabIndex={-1} className="text-sm focus-visible:outline-2 focus-visible:outline-ring" data-testid={id}>
      {error ? <span className="text-destructive">{error}</span> : (message ?? "")}
    </p>
  );
}
