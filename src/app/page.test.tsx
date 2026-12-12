import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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
    const steps = within(section).getAllByRole("listitem");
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
});
