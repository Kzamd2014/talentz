import { render, screen, within } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXPLAINER_FILES, EXPLAINER_SCENES } from "@/content/explainer";
import Home from "./page";

describe("Home page", () => {
  it("shows the product name as the main heading", () => {
    render(<Home />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Talentz" }),
    ).toBeInTheDocument();
  });

  it("links to the project on GitHub", () => {
    render(<Home />);
    expect(
      screen.getByRole("link", { name: /read the project on github/i }),
    ).toHaveAttribute("href", "https://github.com/Kzamd2014/talentz");
  });

  it("shows the three steps of how it works, in order", () => {
    render(<Home />);
    const section = screen.getByRole("region", { name: "How it works" });
    const steps = within(within(section).getAllByRole("list")[0]).getAllByRole("listitem");
    expect(steps.map((s) => s.querySelector("h3")?.textContent)).toEqual([
      "1. Private survey links",
      "2. Gaps and comment themes",
      "3. An action plan for leaders",
    ]);
  });

  it("explains the marks on the sample gap chart", () => {
    render(<Home />);
    for (const label of ["Team score", "Target", "Points below target"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("has a tour video with captions on, controls and no autoplay", () => {
    render(<Home />);
    const section = screen.getByRole("region", { name: "Take the tour" });
    const video = within(section).getByTestId("explainer-video") as HTMLVideoElement;
    expect(video).toHaveAccessibleName("Take the tour");
    expect(video).toHaveAttribute("controls");
    expect(video).not.toHaveAttribute("autoplay");
    const track = video.querySelector("track")!;
    expect(track).toHaveAttribute("kind", "captions");
    expect(track).toHaveAttribute("srclang", "en");
    expect(track).toHaveAttribute("default");
    expect(video.querySelector("source")).toHaveAttribute("src", EXPLAINER_FILES.video);
  });

  it("puts the tour in the opening, beside the headline", () => {
    render(<Home />);
    const headline = screen.getByText("Find out how your team is really doing, then show what changed.");
    const tour = screen.getByRole("region", { name: "Take the tour" });
    expect(headline.parentElement!.parentElement).toContainElement(tour);
    expect(screen.getByRole("region", { name: "How it works" })).not.toContainElement(tour);
  });

  it("shows the whole narration as a transcript", () => {
    render(<Home />);
    const transcript = screen.getByTestId("explainer-transcript");
    for (const scene of EXPLAINER_SCENES) {
      expect(transcript).toHaveTextContent(scene.narration);
      expect(transcript).toHaveTextContent(scene.onScreen);
    }
  });

  it("ships the video, poster and captions it points to", () => {
    const file = (path: string) => join(process.cwd(), "public", path);
    for (const path of Object.values(EXPLAINER_FILES)) expect(existsSync(file(path))).toBe(true);
    const vtt = readFileSync(file(EXPLAINER_FILES.captions), "utf8");
    expect(vtt.startsWith("WEBVTT")).toBe(true);
    // The captions say exactly what the script says.
    const spoken = vtt
      .split("\n\n")
      .slice(1)
      .map((cue) => cue.split("\n").slice(2).join(" "))
      .join(" ")
      .trim();
    expect(spoken).toBe(EXPLAINER_SCENES.map((s) => s.narration).join(" "));
  });
});
