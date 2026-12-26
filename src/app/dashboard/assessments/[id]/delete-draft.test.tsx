// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DeleteDraft } from "./delete-draft";

const m = vi.hoisted(() => ({ remove: vi.fn() }));
vi.mock("../actions", () => ({ deleteDraftAction: m.remove }));
afterEach(cleanup);

it("asks first, keeps the keyboard in place and says what is lost", () => {
  render(<DeleteDraft assessmentId="a1" people={3} codes={10} />);
  expect(screen.getByText(/the 3 people on its list are\s+deleted for good. Access codes you have printed/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
  const keep = screen.getByRole("button", { name: "Keep it" });
  expect(document.activeElement).toBe(keep);
  fireEvent.click(keep);
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Delete draft" }));
  expect(m.remove).not.toHaveBeenCalled();
});

it("says when it couldn't be deleted, and clears that on Keep it", async () => {
  m.remove.mockResolvedValue({ error: "No longer a draft." });
  render(<DeleteDraft assessmentId="a1" people={0} />);
  fireEvent.click(screen.getByRole("button", { name: "Delete draft" }));
  fireEvent.click(screen.getByRole("button", { name: "Yes, delete the draft" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("No longer a draft."));
  // The buttons do nothing until the attempt is over, a moment after the message shows.
  await waitFor(() => expect(screen.getByRole("button", { name: "Keep it" }).getAttribute("aria-disabled")).toBeNull());
  fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
});
