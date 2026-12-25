import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HelpLink } from "./help-link";

let pathname: string | null = null;
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

describe("HelpLink", () => {
  it("opens the page's own guide in a new tab, so typed answers aren't lost", () => {
    pathname = "/s/token";
    render(<HelpLink />);
    const link = screen.getByRole("link", { name: "Help with this page (opens in a new tab)" });
    expect(link).toHaveAttribute("href", "/help/answer-a-survey");
    expect(link).toHaveAttribute("target", "_blank");
  });
  it("opens all the guides when the page has none", () => {
    pathname = "/";
    render(<HelpLink />);
    expect(screen.getByRole("link", { name: "Help (opens in a new tab)" })).toHaveAttribute("href", "/help");
  });
  it("stays out of Help itself, and out of the footer where the page already has it", () => {
    pathname = "/help/anonymity";
    const { container, rerender } = render(<HelpLink />);
    expect(container).toBeEmptyDOMElement();
    pathname = "/dashboard/people";
    rerender(<HelpLink publicOnly />);
    expect(container).toBeEmptyDOMElement();
  });
});
