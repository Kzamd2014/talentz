import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { PlanAction } from "@/lib/data/plan-actions";
import { ActionList } from "./action-list";
import { setActionStatusAction } from "./actions";

vi.mock("./actions", () => ({ setActionStatusAction: vi.fn() }));
const save = vi.mocked(setActionStatusAction);
beforeEach(() => save.mockReset());

const action: PlanAction = {
  id: "a0", title: "Brief leads", owner: null, dueOn: "2027-01-01", duePhrase: null, status: "not_started", doneOn: null, aboutStakeholder: false,
  source: { kind: "change-plan", id: "c1", name: "New rota" },
};

it("keeps a later saved status when an earlier save fails", async () => {
  let failFirst: (result: { error: string }) => void = () => {};
  save.mockReturnValueOnce(new Promise((resolve) => (failFirst = resolve))).mockResolvedValueOnce({ ok: true });
  render(<ActionList actions={[action]} today="2027-01-05" show="open" />);
  const select = screen.getByLabelText("Status of Brief leads, New rota");
  fireEvent.change(select, { target: { value: "in_progress" } });
  fireEvent.change(select, { target: { value: "done" } });
  await waitFor(() => expect(screen.getByTestId("action-status")).toHaveTextContent("Saved: done."));
  failFirst({ error: "Late failure" });
  await new Promise((r) => setTimeout(r, 0));
  expect(select).toHaveValue("done");
  expect(screen.getByTestId("action-status")).toHaveTextContent("Saved: done.");
});

it("takes a new list from the server over what was chosen before", async () => {
  save.mockResolvedValue({ ok: true });
  const { rerender } = render(<ActionList actions={[action]} today="2027-01-05" show="open" />);
  const select = screen.getByLabelText("Status of Brief leads, New rota");
  fireEvent.change(select, { target: { value: "done" } });
  await waitFor(() => expect(screen.getByTestId("action-status")).toHaveTextContent("Saved: done."));
  rerender(<ActionList actions={[{ ...action, status: "in_progress" }]} today="2027-01-05" show="open" />);
  expect(select).toHaveValue("in_progress");
  expect(screen.getByTestId("action-status")).toBeEmptyDOMElement();
});

it("goes back to the stored status when a save fails, and names the action", async () => {
  save.mockResolvedValue({ error: "Gone." });
  render(<ActionList actions={[action]} today="2027-01-05" show="open" />);
  const select = screen.getByLabelText("Status of Brief leads, New rota");
  fireEvent.change(select, { target: { value: "in_progress" } });
  fireEvent.change(select, { target: { value: "done" } });
  await waitFor(() => expect(screen.getByTestId("action-status")).toHaveTextContent("“Brief leads” wasn't saved. Gone."));
  expect(select).toHaveValue("not_started");
});
