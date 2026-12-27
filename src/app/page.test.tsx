import { render, screen, within } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXPLAINER_FILES, EXPLAINER_SCENES } from "@/content/explainer";
import Home from "./page";

describe("Home page", () => {
  it("opens with one main heading that says what Talentz is for", () => {
    render(<Home />);
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent("Find out how your team is really doing, then show what changed");
    expect(screen.getByTestId("opening")).toContainElement(headings[0]);
  });

  it("opens with a chart of what changed, with the same figures in words", () => {
    render(<Home />);
    const chart = within(screen.getByTestId("opening")).getByRole("figure");
    expect(chart).toHaveTextContent(/sample figures/i);
    expect(chart.querySelector("figcaption")).toHaveTextContent("Workload: 2.7 in autumn, 2.8 in March, target 4.2.");
    expect(chart.querySelector("figcaption")).toHaveTextContent("Teamwork: 3.5 in autumn, 4.0 in March, target 4.2.");
  });

  it("describes the team photo for screen readers", () => {
    render(<Home />);
    expect(screen.getByRole("img", { name: /five colleagues around a meeting table/i })).toBeInTheDocument();
  });

  it("has menu links that go to parts of the page that exist", () => {
    const { container } = render(<Home />);
    const jumps = within(screen.getByRole("navigation", { name: "Main" }))
      .getAllByRole("link")
      .map((l) => l.getAttribute("href")!)
      .filter((href) => href.startsWith("#"));
    expect(jumps).toHaveLength(3);
    for (const href of jumps) expect(container.querySelector(href), href).not.toBeNull();
  });

  it("links to the project on GitHub", () => {
    render(<Home />);
    expect(
      screen.getByRole("link", { name: /read the project on github/i }),
    ).toHaveAttribute("href", "https://github.com/Kzamd2014/talentz");
  });

  it("lists what else Talentz does", () => {
    render(<Home />);
    const section = screen.getByRole("region", { name: /start with one survey/i });
    expect(within(section).getAllByRole("link")).toHaveLength(6);
  });

  it("only links to guides that exist", () => {
    render(<Home />);
    const slugs = screen
      .getAllByRole("link")
      .map((l) => l.getAttribute("href")!)
      .filter((href) => href.startsWith("/help/"))
      .map((href) => href.replace("/help/", ""));
    expect(slugs.length).toBeGreaterThan(10);
    for (const slug of slugs) {
      expect(existsSync(join(process.cwd(), "src/content/help", `${slug}.md`)), slug).toBe(true);
    }
  });

  it("gives the example figures in words, and says they are made up", () => {
    render(<Home />);
    const section = screen.getByRole("region", { name: "What a report shows you" });
    expect(section).toHaveTextContent(/made-up teams with sample figures/i);
    expect(section).toHaveTextContent(/Workload: 2\.8 against a target of 4\.2\./);
    expect(section).toHaveTextContent(/Readiness 3\.38 out of 5/);
    expect(section).toHaveTextContent(/Leading change: up 0\.62\./);
  });

  it("says the statements are not yet validated and links to where they come from", () => {
    render(<Home />);
    expect(screen.getByTestId("template-limits")).toHaveTextContent("not yet validated");
    expect(screen.getByRole("link", { name: "See where the questions come from" })).toBeInTheDocument();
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

  it("offers the tour from the opening", () => {
    render(<Home />);
    const tour = within(screen.getByTestId("opening")).getByRole("link", { name: "Take the tour" });
    expect(tour).toHaveAttribute("href", EXPLAINER_FILES.video);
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
