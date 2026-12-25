import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FailedCard, FailedSection } from "./problem-page";

describe("pages that failed to load", () => {
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ["in the dashboard", FailedSection],
    ["elsewhere", FailedCard],
  ])("%s: announces the problem, names the page and offers another try", (_, Page) => {
    const retry = vi.fn();
    render(<Page error={new Error("secret detail")} retry={retry} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Something went wrong");
    expect(screen.getByRole("alert")).toHaveTextContent("This page didn't load.");
    expect(document.title).toBe("Something went wrong · Talentz");
    expect(document.body).not.toHaveTextContent("secret detail");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
