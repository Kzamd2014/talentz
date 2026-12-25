import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TabLinks } from "./tab-links";

let path = "/a";
vi.mock("next/navigation", () => ({ usePathname: () => path }));

const links = [
  { href: "/a", label: "Overview" },
  { href: "/a/questions", label: "Questions", also: ["/a/preview"] },
];
const marks = () => screen.getAllByRole("link").map((l) => l.getAttribute("aria-current"));

describe("assessment tabs", () => {
  it("marks the tab for the page you are on", () => {
    path = "/a/questions";
    render(<TabLinks links={links} />);
    expect(marks()).toEqual([null, "page"]);
  });

  it("keeps the tab marked on a page opened from it, without calling it the page itself", () => {
    path = "/a/preview";
    render(<TabLinks links={links} />);
    expect(marks()).toEqual([null, "true"]);
  });

  it("keeps it marked one level further down, but not on a page that only starts the same", () => {
    path = "/a/preview/es";
    const { unmount } = render(<TabLinks links={links} />);
    expect(marks()).toEqual([null, "true"]);
    unmount();
    path = "/a/preview-old";
    render(<TabLinks links={links} />);
    expect(marks()).toEqual([null, null]);
  });
});
