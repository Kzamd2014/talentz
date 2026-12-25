import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { startDemo } from "./actions";
import { DemoButton } from "./demo-button";

vi.mock("./actions", () => ({ startDemo: vi.fn(async () => ({})) }));

describe("DemoButton", () => {
  it("offers the practitioner view and the manager view", async () => {
    render(<DemoButton />);
    fireEvent.click(screen.getByRole("button", { name: "Try it as a manager" }));
    await waitFor(() => expect(startDemo).toHaveBeenCalledWith("manager"));
    // A click does nothing until the first try finishes.
    await waitFor(() => expect(screen.getByRole("button", { name: "Try it as a talent practitioner" })).not.toHaveAttribute("aria-disabled"));
    fireEvent.click(screen.getByRole("button", { name: "Try it as a talent practitioner" }));
    await waitFor(() => expect(startDemo).toHaveBeenLastCalledWith("practitioner"));
  });

  it("says under each button what that person sees", () => {
    render(<DemoButton />);
    expect(screen.getByRole("button", { name: "Try it as a talent practitioner" })).toHaveAccessibleDescription(
      /run surveys for your organization/i,
    );
    expect(screen.getByRole("button", { name: "Try it as a manager" })).toHaveAccessibleDescription(
      /your own team's results.*never who answered/i,
    );
  });
});
