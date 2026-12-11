import { render, screen } from "@testing-library/react";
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
});
