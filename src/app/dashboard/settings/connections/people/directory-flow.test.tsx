import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DirectoryPreview } from "@/lib/data/directory-people";
import { applyDirectoryAction, reviewDirectoryAction } from "./actions";
import { DirectoryFlow } from "./directory-flow";

vi.mock("./actions", () => ({ applyDirectoryAction: vi.fn(), reviewDirectoryAction: vi.fn() }));
const review = vi.mocked(reviewDirectoryAction);
const apply = vi.mocked(applyDirectoryAction);

const preview: DirectoryPreview = {
  adds: [{ email: "ada@example.test", name: "Ada Obi", teamName: "Wards" }],
  unclear: [{ email: "board@example.test", name: "Board room", teamName: "Wards" }],
  changes: [{ label: "Kim Lee", was: null, fields: ["email", "team"] }],
  unchanged: 3,
  leavers: [
    { id: "p1", label: "Lee Park", reason: "gone" },
    { id: "p2", label: "Mo Diaz", reason: "moved" },
  ],
  newTeams: ["Wards"],
  managerLinks: [{ team: "Wards", manager: "sam@example.test" }],
  managerNotes: [],
  problems: [],
  goneDepartments: [],
  leaverCounts: { gone: 1, moved: 1, unlinked: 0 },
  quietLocations: false,
  pseudonymous: false,
};
const read = (over: Partial<DirectoryPreview> | null = {}) => ({
  ok: true as const,
  departments: [
    { name: "Finance", people: 4900 },
    { name: "Wards", people: 200 },
    { name: "", people: 2 },
  ],
  chosen: over ? ["Wards"] : null,
  leftOut: { guests: 1, turnedOff: 2 },
  preview: over ? { ...preview, ...over } : null,
  fingerprint: over ? "f1" : null,
});
const box = (name: string | RegExp) => screen.getByRole<HTMLInputElement>("checkbox", { name });

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it("asks for departments first, and stops a choice over the limit", async () => {
  review.mockResolvedValue(read(null));
  render(<DirectoryFlow />);
  await waitFor(() => box(/^Wards/));
  expect(screen.queryByTestId("directory-preview")).toBeNull();
  expect(box(/No department/).checked).toBe(false);
  fireEvent.click(box(/^Wards/));
  fireEvent.click(box(/Finance/));
  expect(screen.getByTestId("department-total").textContent).toMatch(/5,100 people.*fewer/);
  fireEvent.click(screen.getByRole("button", { name: /preview/i }));
  expect(review).toHaveBeenCalledTimes(1);
  fireEvent.click(box(/Finance/));
  fireEvent.click(screen.getByRole("button", { name: /preview/i }));
  await waitFor(() => expect(review).toHaveBeenLastCalledWith(["Wards"]));
});

it("starts leavers, manager links and unclear entries unticked, and sends only what is ticked", async () => {
  review.mockResolvedValue(read());
  apply.mockResolvedValue({ ok: true, summary: { added: 1, updated: 1, removed: 1, teamsCreated: 1, managersLinked: 0, leftAlone: 0 } });
  render(<DirectoryFlow />);
  await waitFor(() => screen.getByTestId("directory-preview"));
  for (const name of [/Lee Park/, /Mo Diaz/, /sam@example.test/, /Board room/]) expect(box(name).checked).toBe(false);
  expect(box(/Add 1 person/).checked).toBe(true);
  expect(box(/Update 1 person/).checked).toBe(true);
  fireEvent.click(box(/Lee Park/));
  fireEvent.click(screen.getByRole("button", { name: "Apply and remove 1 person" }));
  await waitFor(() => expect(document.activeElement?.textContent).toBe("Changes applied"));
  expect(apply).toHaveBeenCalledWith({ fingerprint: "f1", adds: true, changes: true, unclear: [], leavers: ["p1"], allLeavers: false, managerLinks: [] });
});

it("shows only a number of leavers in pseudonymous mode, with one unticked box", async () => {
  review.mockResolvedValue(read({ pseudonymous: true, changes: [], quietLocations: true, leavers: [], leaverCounts: { gone: 2, moved: 1, unlinked: 0 } }));
  render(<DirectoryFlow />);
  await waitFor(() => screen.getByTestId("directory-preview"));
  expect(box(/Remove the 2 people/).checked).toBe(false);
  expect(box("Update office locations").checked).toBe(true);
});

it("shows the new preview, with ticks reset, when things changed in the meantime", async () => {
  review.mockResolvedValue(read());
  apply.mockResolvedValue({ ok: false, changed: true, reconnect: false, error: "Something changed." });
  render(<DirectoryFlow />);
  await waitFor(() => screen.getByTestId("directory-preview"));
  fireEvent.click(box(/Lee Park/));
  fireEvent.click(screen.getByRole("button", { name: /^Apply/ }));
  await waitFor(() => expect(review).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(box(/Lee Park/).checked).toBe(false));
  expect(screen.getByRole("alert").textContent).toContain("Something changed.");
});

it("offers a way to reconnect when access has ended", async () => {
  review.mockResolvedValue({ ok: false, reconnect: true, error: "Access has ended." });
  render(<DirectoryFlow />);
  await waitFor(() => screen.getByRole("link", { name: /Connections/ }));
  expect(screen.getByRole("alert").textContent).toContain("Access has ended.");
});

it("keeps focus somewhere useful while it reads again, and says when it has finished", async () => {
  review.mockResolvedValueOnce({ ok: false, reconnect: false, error: "Couldn't read it." });
  render(<DirectoryFlow />);
  const status = screen.getByTestId("directory-reading");
  let finish: (r: ReturnType<typeof read>) => void = () => {};
  await waitFor(() => screen.getByRole("button", { name: "Try again" }));
  review.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(document.activeElement).toBe(status));
  finish(read(null));
  await waitFor(() => expect(document.activeElement?.textContent).toContain("Choose departments"));
  expect(status.textContent).toMatch(/Directory read/);
});

it("ties the missing choice to the departments, clears it once one is ticked, and warns about an unsaved choice", async () => {
  review.mockResolvedValue(read());
  render(<DirectoryFlow />);
  await waitFor(() => box(/^Wards/));
  fireEvent.click(box(/^Wards/));
  expect(screen.getByText(/You changed departments/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /preview/i }));
  await waitFor(() => expect(document.activeElement?.textContent).toContain("Choose at least one department."));
  expect(screen.getByRole("group", { name: "Departments to bring in" }).getAttribute("aria-describedby")).toBe("directory-problem");
  fireEvent.click(box(/^Wards/));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByText(/You changed departments/)).toBeNull();
});

it("has nothing to apply when everything matches", async () => {
  review.mockResolvedValue(read({ adds: [], unclear: [], changes: [], leavers: [], leaverCounts: { gone: 0, moved: 0, unlinked: 0 }, managerLinks: [], newTeams: [] }));
  render(<DirectoryFlow />);
  await waitFor(() => screen.getByText(/matches the directory/));
  expect(screen.queryByRole("button", { name: /^Apply/ })).toBeNull();
});
