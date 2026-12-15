"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { EXPLAINER_FILES, EXPLAINER_SCENES } from "@/content/explainer";

/** Fired by the "Play the tour" card and "Watch the tour" button, with the rectangle the player grows from. */
export const OPEN_TOUR_EVENT = "talentz:open-tour";
export type OpenTourDetail = { opener?: HTMLElement };

const DURATION = 380;
const EASING = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const SHADE = "rgb(13 8 25 / 0.75)";
const CLEAR = "rgb(13 8 25 / 0)";

/** The transform that puts the panel over the element it grew from. */
function shrunkTo(panel: HTMLElement, el: HTMLElement | null) {
  if (!el || !el.isConnected) return null;
  const from = el.getBoundingClientRect();
  const to = panel.getBoundingClientRect();
  if (!from.width || !to.width) return null;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${from.width / to.width}, ${from.height / to.height})`;
}

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The tour video in a centered pop-up. It grows out of whatever was clicked,
 * starts playing because the person asked to, keeps captions on, and when the
 * video ends or is closed (X, Escape or a click outside) it shrinks back into
 * that card and focus returns there. With reduced motion it simply appears and
 * disappears. A native modal <dialog> keeps keyboard focus inside while open.
 */
export function TourLightbox() {
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const closing = useRef(false);

  useEffect(() => {
    const open = (event: Event) => {
      const d = dialog.current;
      const p = panel.current;
      if (!d || !p || d.open) return;
      opener.current = (event as CustomEvent<OpenTourDetail>).detail?.opener ?? (document.activeElement as HTMLElement | null);
      closing.current = false;
      d.showModal();
      const from = reduceMotion() || typeof p.animate !== "function" ? null : shrunkTo(p, opener.current);
      if (from) {
        p.animate([{ transform: from, opacity: 0.7 }, { transform: "none", opacity: 1 }], { duration: DURATION, easing: EASING });
        d.animate([{ backgroundColor: CLEAR }, { backgroundColor: SHADE }], { duration: DURATION });
      }
      const v = video.current;
      if (v) {
        v.currentTime = 0;
        void v.play().catch(() => {});
        v.focus({ preventScroll: true });
      }
    };
    window.addEventListener(OPEN_TOUR_EVENT, open);
    return () => window.removeEventListener(OPEN_TOUR_EVENT, open);
  }, []);

  /** Shrink back into the card, then close. */
  const close = () => {
    const d = dialog.current;
    const p = panel.current;
    if (!d?.open || closing.current) return;
    closing.current = true;
    video.current?.pause();
    const to = !p || reduceMotion() || typeof p.animate !== "function" ? null : shrunkTo(p, opener.current);
    if (!p || !to) {
      d.close();
      return;
    }
    d.animate([{ backgroundColor: SHADE }, { backgroundColor: CLEAR }], { duration: DURATION, fill: "forwards" });
    const shrink = p.animate([{ transform: "none", opacity: 1 }, { transform: to, opacity: 0.7 }], {
      duration: DURATION,
      easing: EASING,
      fill: "forwards",
    });
    shrink.onfinish = () => {
      d.close();
      d.getAnimations().forEach((a) => a.cancel());
      shrink.cancel();
    };
  };


  return (
    <dialog
      ref={dialog}
      aria-labelledby="tour-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClose={() => {
        closing.current = false;
        video.current?.pause();
        opener.current?.focus();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
      className="m-0 h-dvh max-h-none w-dvw max-w-none bg-[rgb(13_8_25/0.75)] p-4 text-foreground backdrop:bg-transparent open:grid open:place-items-center sm:p-8"
      data-testid="tour-dialog"
    >
      <div ref={panel} className="max-h-full w-full max-w-5xl overflow-y-auto rounded-2xl bg-ink shadow-2xl">
        <div className="flex items-center justify-between gap-4 px-5 py-3 text-white">
          <h2 id="tour-dialog-title" className="font-serif text-lg font-semibold">
            Take the tour
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label="Close the tour"
            className="grid size-9 place-items-center rounded-md text-[#cdc2e3] hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        <video
          ref={video}
          controls
          playsInline
          preload="none"
          poster={EXPLAINER_FILES.poster}
          aria-labelledby="tour-dialog-title"
          aria-describedby="tour-transcript-intro"
          className="aspect-video w-full bg-black"
          data-testid="tour-dialog-video"
          onEnded={close}
        >
          <source src={EXPLAINER_FILES.video} type="video/mp4" />
          <track kind="captions" src={EXPLAINER_FILES.captions} srcLang="en" label="English" default />
          Your browser can&apos;t play this video. The transcript below has everything it says.
        </video>
        <details className="px-5 py-3 text-sm text-[#e9e3f5]">
          <summary className="cursor-pointer rounded-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
            Read the transcript
          </summary>
          <p id="tour-transcript-intro" className="mt-3 text-[#cdc2e3]">
            A screen recording of the Talentz demo with a spoken guide and soft background music. What is on screen and
            what the guide says, scene by scene:
          </p>
          <ol className="mt-3 space-y-3" data-testid="explainer-transcript">
            {EXPLAINER_SCENES.map((scene) => (
              <li key={scene.id}>
                <p className="font-semibold text-white">{scene.title}</p>
                <p className="leading-relaxed">
                  <span className="text-[#cdc2e3]">On screen: </span>
                  {scene.onScreen}
                </p>
                <p className="leading-relaxed">
                  <span className="text-[#cdc2e3]">Guide: </span>
                  {scene.narration}
                </p>
              </li>
            ))}
          </ol>
        </details>
      </div>
    </dialog>
  );
}
