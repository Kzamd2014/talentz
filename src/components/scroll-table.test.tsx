import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScrollTable } from "./scroll-table";

let resized: () => void = () => {};
class FakeObserver {
  constructor(callback: () => void) {
    resized = callback;
  }
  observe() {}
  disconnect() {}
}

function renderAt(content: number, box: number) {
  vi.stubGlobal("ResizeObserver", FakeObserver);
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(content);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(box);
  render(
    <ScrollTable label="Table of teams">
      <table />
    </ScrollTable>,
  );
  act(() => resized());
}

describe("ScrollTable", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("can be reached with the keyboard when the table is wider than the screen", () => {
    renderAt(600, 300);
    expect(screen.getByRole("region", { name: "Table of teams" })).toHaveAttribute("tabindex", "0");
  });

  it("adds no extra stop when everything fits", () => {
    renderAt(300, 300);
    expect(screen.queryByRole("region")).toBeNull();
  });
});
