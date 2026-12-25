"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";

const EVERY_MS = 60_000;
const noSubscription = () => () => {};

/**
 * Keeps a shared report current: checks for new figures every minute while
 * the tab is visible, and as soon as it becomes visible again. The reader can
 * pause this. Says when it last checked, in the reader's own time.
 */
export function LiveRefresh({ updatedAt, live }: { updatedAt: string; live: boolean }) {
  const router = useRouter();
  const [paused, setPaused] = useState(false);
  // In the reader's own time zone, so only on the client (null while rendering on the server).
  const time = useSyncExternalStore(
    noSubscription,
    () => new Date(updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
    () => null,
  );

  useEffect(() => {
    if (!live || paused) return;
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(refresh, EVERY_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [live, paused, router]);

  if (!live) return <span data-testid="updated-at">These results are final.</span>;
  return (
    <span data-testid="updated-at">
      {paused ? "Updates paused." : "Checks for new figures every minute."}
      {time ? ` Last checked ${time}.` : null}{" "}
      <button
        type="button"
        aria-pressed={paused}
        onClick={() => setPaused(!paused)}
        className="rounded underline underline-offset-4 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
      >
        Pause updates
      </button>
    </span>
  );
}
