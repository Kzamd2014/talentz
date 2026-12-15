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

/** "Watch the tour" as a button next to "Try the demo". */
export function WatchTourLink({ className }: { className?: string }) {
  return (
    <a
      href={EXPLAINER_FILES.video}
      onClick={playTour}
      aria-haspopup="dialog"
      className={cn(
        "inline-flex h-10 items-center gap-2.5 rounded-md border bg-card px-4 text-sm font-medium shadow-xs hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
        className,
      )}
    >
      <PlayDot className="size-6 bg-brass text-white" />
      Watch the tour
    </a>
  );
}

/** The video card floating beside the picture of a report. */
export function TourButton({ className }: { className?: string }) {
  return (
    <a
      href={EXPLAINER_FILES.video}
      onClick={playTour}
      aria-haspopup="dialog"
      className={cn(
        "group block overflow-hidden rounded-xl border bg-card shadow-[0_22px_44px_-16px_rgb(30_22_51/0.5)] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
        className,
      )}
    >
      <span className="relative grid h-32 place-items-center bg-[linear-gradient(135deg,#2a1b4a,#6f35d6_60%,#c8508f)]">
        <PlayDot className="size-14 bg-white text-primary shadow-[0_0_0_8px_rgb(255_255_255/0.18)] transition-transform group-hover:scale-105 motion-reduce:transition-none" />
        <span className="absolute right-2.5 bottom-2 rounded bg-black/45 px-1.5 py-0.5 text-xs text-white">1:32 · captions</span>
      </span>
      <span className="flex items-center justify-between px-4 py-2.5 text-sm">
        <span className="font-semibold">Play the tour</span>
        <span className="text-muted-foreground">90 seconds</span>
      </span>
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
