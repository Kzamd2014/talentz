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
  await waitFor(() => expect(screen.getByTestId("action-status")).toHaveTextContent("“Brief leads” saved: done."));
  failFirst({ error: "Late failure" });
  await new Promise((r) => setTimeout(r, 0));
  expect(select).toHaveValue("done");
  expect(screen.getByTestId("action-status")).toHaveTextContent("“Brief leads” saved: done.");
});

it("keeps an error in view while another action saves", async () => {
  save.mockResolvedValueOnce({ error: "Gone." }).mockResolvedValueOnce({ ok: true });
  render(<ActionList actions={[action, { ...action, id: "a1", title: "Run a drop-in" }]} today="2027-01-05" show="open" />);
  fireEvent.change(screen.getByLabelText("Status of Brief leads, New rota"), { target: { value: "done" } });
  fireEvent.change(screen.getByLabelText("Status of Run a drop-in, New rota"), { target: { value: "done" } });
  await waitFor(() => expect(screen.getByTestId("action-status")).toHaveTextContent("“Run a drop-in” saved: done."));
  expect(screen.getByTestId("action-status")).toHaveTextContent("“Brief leads” wasn't saved. Gone.");
});

it("takes a new list from the server over what was chosen before", async () => {
  save.mockResolvedValue({ ok: true });
  const { rerender } = render(<ActionList actions={[action]} today="2027-01-05" show="open" />);
  const select = screen.getByLabelText("Status of Brief leads, New rota");
  fireEvent.change(select, { target: { value: "done" } });
  await waitFor(() => expect(screen.getByTestId("action-status")).toHaveTextContent("“Brief leads” saved: done."));
  rerender(<ActionList actions={[{ ...action, status: "in_progress" }]} today="2027-01-05" show="open" />);
  expect(select).toHaveValue("in_progress");
  expect(screen.getByTestId("action-status")).toBeEmptyDOMElement();
});

it("shows a planned message with who it's for, and only as done or not", () => {
  render(<ActionList actions={[{ ...action, title: "Why this change", owner: "Sponsor", comm: { kind: "message", audience: "Everyone" }, source: { kind: "comms", id: "c1", name: "New rota" } }]} today="2027-01-05" show="open" />);
  expect(screen.getByTestId("actions-overdue")).toHaveTextContent("Message for everyone · From Sponsor · Was due Jan 1, 2027");
  expect(screen.getByRole("link", { name: /New rota\s*messages and training/ })).toHaveAttribute("href", "/dashboard/changes/c1/comms");
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Not started", "Done"]);
});

it("tells apart two trainings with the same title", async () => {
  save.mockResolvedValue({ ok: true });
  const training = (id: string, audience: string): PlanAction => ({ ...action, id, title: "Practice", comm: { kind: "training", audience }, source: { ...action.source, kind: "comms" } });
  render(<ActionList actions={[training("t1", "Sales"), training("t2", "Finance")]} today="2027-01-05" show="open" />);
  fireEvent.change(screen.getByLabelText("Status of Practice for Finance, New rota"), { target: { value: "done" } });
  await waitFor(() => expect(screen.getByTestId("action-status")).toHaveTextContent("“Practice for Finance” saved: done."));
  expect(save).toHaveBeenCalledWith("comms", "c1", "t2", "done");
  expect(screen.getByLabelText("Status of Practice for Sales, New rota")).toHaveValue("not_started");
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
