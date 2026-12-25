"use client";

import { useMounted } from "@/components/report/use-mounted";

/** A date and time in the reader's own time zone. */
export function LocalTime({ iso }: { iso: string }) {
  // The server writes its own time zone; a new key makes the browser write the reader's.
  const mounted = useMounted();
  return (
    <time key={String(mounted)} dateTime={iso} suppressHydrationWarning>
      {new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
    </time>
  );
}
