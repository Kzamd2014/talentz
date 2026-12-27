import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FocusOnMount } from "./focus-on-mount";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const page = (
  <>
    <h1 id="title" tabIndex={-1}>
      Saved
    </h1>
    <button type="button">Next</button>
    <FocusOnMount id="title" />
  </>
);

it("moves focus to the message", () => {
  render(page);
  vi.advanceTimersByTime(100);
  expect(screen.getByRole("heading")).toHaveFocus();
});

it("leaves someone who has already started on the page where they are", () => {
  render(page);
  const button = screen.getByRole("button");
  fireEvent.pointerDown(button);
  button.focus();
  vi.advanceTimersByTime(100);
  expect(button).toHaveFocus();
});

it("steps back when something was pressed before the page was ready", () => {
  // jsdom has no navigation entry of its own.
  const loaded = vi.fn(() => [{ name: window.location.href }]);
  vi.stubGlobal("performance", Object.assign(Object.create(performance), { getEntriesByType: loaded }));
  render(page);
  // The result of an earlier press takes focus, with no new press.
  screen.getByRole("button").focus();
  vi.advanceTimersByTime(100);
  expect(screen.getByRole("button")).toHaveFocus();
  vi.unstubAllGlobals();
});
