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

  it("lists what else Talentz does, each with a guide that exists", () => {
    render(<Home />);
    const section = screen.getByRole("region", { name: "What you can do with it" });
    const links = within(section).getAllByRole("link");
    expect(links).toHaveLength(6);
    for (const link of links) {
      const slug = link.getAttribute("href")!.replace("/help/", "");
      expect(existsSync(join(process.cwd(), "src/content/help", `${slug}.md`)), slug).toBe(true);
    }
  });

  it("explains the marks on the sample gap chart", () => {
    render(<Home />);
    const howItWorks = screen.getByRole("region", { name: "How it works" });
    for (const label of ["Team score", "Target", "Points below target"]) {
      expect(within(howItWorks).getByText(label)).toBeInTheDocument();
    }
  });

  it("has a tour video with captions on, controls and no autoplay", () => {
    render(<Home />);
    const video = screen.getByTestId("tour-dialog-video") as HTMLVideoElement;
    expect(video).toHaveAccessibleName("Take the tour");
    expect(video).toHaveAttribute("controls");
    expect(video).not.toHaveAttribute("autoplay");
    const track = video.querySelector("track")!;
    expect(track).toHaveAttribute("kind", "captions");
    expect(track).toHaveAttribute("srclang", "en");
    expect(track).toHaveAttribute("default");
    expect(video.querySelector("source")).toHaveAttribute("src", EXPLAINER_FILES.video);
  });

  it("puts a gradient on the last words of the headline only", () => {
    render(<Home />);
    const headline = screen.getByTestId("headline");
    expect(headline).toHaveTextContent("Find out how your team is really doing, then show what changed.");
    const accent = within(headline).getByText("what changed.");
    expect(accent.className).toContain("bg-clip-text");
  });

  it("opens in the peach colors, with the rest of the page unchanged", () => {
    const { container } = render(<Home />);
    const opening = container.querySelector(".theme-peach")!;
    expect(opening).toContainElement(screen.getByTestId("headline"));
    expect(opening).not.toContainElement(screen.getByRole("region", { name: "How it works" }));
  });

  it("shows a trust row under the buttons", () => {
    render(<Home />);
    const row = screen.getByRole("list", { name: "Why you can trust it" });
    expect(within(row).getAllByRole("listitem").map((li) => li.textContent?.trim())).toEqual([
      "Open source",
      "MIT license",
      "Your data stays yours",
    ]);
  });

  it("describes the picture of a report for screen readers", () => {
    render(<Home />);
    const figure = within(screen.getByTestId("hero-report")).getByRole("figure");
    expect(figure.querySelector("figcaption")).toHaveTextContent(/Example report\..*Workload: 2\.8 against a target of 4\.2\./);
    expect(figure).toHaveTextContent(/shown only when 5 or more people answered/);
  });

  it("offers the tour only from the opening, with no separate tour section", () => {
    render(<Home />);
    const play = within(screen.getByTestId("hero-report")).getByTestId("tour-card");
    expect(play).toHaveAttribute("href", EXPLAINER_FILES.video);
    expect(screen.queryByRole("region", { name: "Take the tour" })).toBeNull();
    expect(screen.getByRole("region", { name: "How it works" })).not.toContainElement(play);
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
    // A Windows checkout may have CRLF line endings.
    const vtt = readFileSync(file(EXPLAINER_FILES.captions), "utf8").replace(/\r\n/g, "\n");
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
