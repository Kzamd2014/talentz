import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { EXPLAINER_FILES, EXPLAINER_SCENES } from "@/content/explainer";
import { TourButton, WatchTourLink } from "./tour-button";
import { TourLightbox } from "./tour-lightbox";

beforeAll(() => {
  // jsdom has no media playback or matchMedia, and may lack modal dialogs.
  window.HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  window.HTMLMediaElement.prototype.pause = vi.fn();
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q }) as MediaQueryList);
  const proto = window.HTMLDialogElement.prototype;
  if (!proto.showModal) {
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute("open");
      this.dispatchEvent(new Event("close"));
    };
  }
});

function setup() {
  render(
    <>
      <WatchTourLink />
      <TourButton />
      <TourLightbox />
    </>,
  );
  return screen.getByTestId("tour-dialog") as HTMLDialogElement;
}

describe("Tour pop-up", () => {
  it("opens from the play card, plays with captions on, and closes with the X", () => {
    const dialog = setup();
    expect(dialog.open).toBe(false);
    fireEvent.click(screen.getByTestId("tour-card"));
    expect(dialog.open).toBe(true);
    const video = screen.getByTestId("tour-dialog-video") as HTMLVideoElement;
    expect(video.play).toHaveBeenCalled();
    expect(video).toHaveAttribute("controls");
    expect(video).not.toHaveAttribute("autoplay");
    expect(video.querySelector("track")).toHaveAttribute("default");
    fireEvent.click(screen.getByRole("button", { name: "Close the tour", hidden: true }));
    expect(dialog.open).toBe(false);
    expect(video.pause).toHaveBeenCalled();
  });

  it("opens from the Take the tour button too", () => {
    const dialog = setup();
    fireEvent.click(screen.getByRole("link", { name: "Take the tour" }));
    expect(dialog.open).toBe(true);
  });

  it("keeps the whole narration as a transcript in the pop-up", () => {
    setup();
    const transcript = within(screen.getByTestId("tour-dialog")).getByTestId("explainer-transcript");
    for (const scene of EXPLAINER_SCENES) {
      expect(transcript).toHaveTextContent(scene.narration);
      expect(transcript).toHaveTextContent(scene.onScreen);
    }
  });

  it("has no Play the tour or 90 seconds label", () => {
    setup();
    expect(screen.queryByText(/play the tour/i)).toBeNull();
    expect(screen.queryByText(/90 seconds/i)).toBeNull();
  });

  it("still opens the video without script", () => {
    setup();
    const links = screen.getAllByRole("link", { name: /^take the tour/i });
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute("href", EXPLAINER_FILES.video);
      expect(link).toHaveAttribute("aria-haspopup", "dialog");
    }
  });
});
