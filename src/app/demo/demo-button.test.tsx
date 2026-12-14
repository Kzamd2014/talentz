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
    fireEvent.click(screen.getByRole("button", { name: "Try the demo" }));
    await waitFor(() => expect(startDemo).toHaveBeenLastCalledWith("practitioner"));
  });
});
