import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardNav } from "./dashboard-nav";

let pathname = "/dashboard";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

describe("DashboardNav", () => {
  beforeEach(() => {
    pathname = "/dashboard";
  });

  it("links every dashboard section and the new assessment page", () => {
    render(<DashboardNav account={<p>Acme</p>} />);
    const nav = screen.getByRole("navigation", { name: "Main", hidden: true });
    for (const [name, href] of [
      ["Home", "/dashboard"],
      ["Ask a question", "/dashboard/ask"],
      ["Assessments", "/dashboard/assessments"],
      ["Change projects", "/dashboard/changes"],
      ["Training", "/dashboard/training"],
      ["Actions", "/dashboard/actions"],
      ["Roles and paths", "/dashboard/roles"],
      ["People", "/dashboard/people"],
      ["Plans", "/dashboard/plans"],
      ["Templates", "/dashboard/templates"],
      ["Settings", "/dashboard/settings"],
      ["Help", "/help"],
    ]) {
      expect(nav.querySelector(`a[href="${href}"]`)).toHaveTextContent(name);
    }
    expect(screen.getByText("New assessment").closest("a")).toHaveAttribute("href", "/dashboard/assessments/new");
    expect(screen.getByText("Acme")).toBeInTheDocument();
  });

  it("groups the sections under headings, each link once", () => {
    render(<DashboardNav account={null} />);
    const nav = screen.getByRole("navigation", { name: "Main", hidden: true });
    expect([...nav.querySelectorAll("ul")].map((ul) => ul.getAttribute("aria-label"))).toEqual([null, "Surveys and change", "Talent", "Organization"]);
    const hrefs = [...nav.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toHaveLength(16);
    expect(new Set(hrefs).size).toBe(16);
  });

  it("marks the section of the current page", () => {
    pathname = "/dashboard/assessments/abc/results";
    render(<DashboardNav account={null} />);
    const current = document.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent("Assessments");
  });

  it("opens and closes the phone menu", () => {
    render(<DashboardNav account={null} />);
    const open = screen.getByRole("button", { name: "Open menu" });
    expect(open).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(open);
    expect(open).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Close menu" })).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(open).toHaveAttribute("aria-expanded", "false");
    expect(open).toHaveFocus();
  });

  it("closes the phone menu when tapping beside it", () => {
    render(<DashboardNav account={null} />);
    const open = screen.getByRole("button", { name: "Open menu" });
    fireEvent.click(open);
    const backdrop = screen.getByTestId("menu-backdrop");
    // An inert element ignores real taps, which a simulated click would not show.
    expect(backdrop.inert).toBeFalsy();
    fireEvent.click(backdrop);
    expect(open).toHaveAttribute("aria-expanded", "false");
    expect(open).toHaveFocus();
  });

  it("closes the phone menu after following a link", () => {
    render(<DashboardNav account={null} />);
    const open = screen.getByRole("button", { name: "Open menu" });
    fireEvent.click(open);
    fireEvent.click(screen.getByRole("link", { name: "People" }));
    expect(open).toHaveAttribute("aria-expanded", "false");
  });
});
