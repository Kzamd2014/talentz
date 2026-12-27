"use client";

import type { MouseEvent } from "react";
import { EXPLAINER_FILES } from "@/content/explainer";
import { cn } from "@/lib/utils";
import { OPEN_TOUR_EVENT, type OpenTourDetail } from "./tour-lightbox";

/** Open the tour in the centered pop-up, growing from what was clicked. Without script, the link opens the video file itself. */
function playTour(event: MouseEvent<HTMLAnchorElement>) {
  if (!document.querySelector("[data-testid='tour-dialog']")) return;
  event.preventDefault();
  const detail: OpenTourDetail = { opener: event.currentTarget };
  window.dispatchEvent(new CustomEvent(OPEN_TOUR_EVENT, { detail }));
}

/** "Take the tour" as a button next to "Try the demo". */
export function WatchTourLink({ className }: { className?: string }) {
  return (
    <a
      href={EXPLAINER_FILES.video}
      onClick={playTour}
      aria-haspopup="dialog"
      className={cn(
        "inline-flex h-10 items-center gap-2.5 rounded-md border bg-card px-4 text-sm font-medium shadow-xs hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden",
        className,
      )}
    >
      <PlayDot className="size-6 bg-brass text-white" />
      Take the tour
    </a>
  );
}

function PlayDot({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("grid shrink-0 place-items-center rounded-full", className)}>
      <svg viewBox="0 0 10 12" className="ml-0.5 h-[40%] w-[40%]" fill="currentColor">
        <path d="M1 1l8 5-8 5z" />
      </svg>
    </span>
  );
}
