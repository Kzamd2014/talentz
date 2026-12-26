// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AddPeopleForm } from "./add-people-form";
import { SendPanel } from "./send-panel";

const m = vi.hoisted(() => ({ invite: vi.fn(), remind: vi.fn(), add: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh: m.refresh }) }));
vi.mock("../invite-actions", () => ({ sendInvitationsAction: m.invite, sendRemindersAction: m.remind, copyLinksAction: vi.fn(), changeStatusAction: vi.fn(), addPeopleAction: m.add }));

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

const panel = () => render(<SendPanel assessmentId="a1" accepting status="open" invited={3000} unsent={1000} sent={2000} responses={10} demo={false} />);
/** A reply that comes when the test says so. */
function held() {
  let reply!: (value: object) => void;
  return { promise: new Promise((r) => (reply = r)), reply: (v: object) => reply(v) };
}

it("says that sending has begun, calls again until nobody is left and adds up the total", async () => {
  const first = held();
  m.invite.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ sent: 600, failed: 0, left: 0 });
  panel();
  fireEvent.click(screen.getByRole("button", { name: "Email links to 1,000 people" }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/Keep this page open/));
  expect(screen.getByRole("button", { name: "Stop sending" })).toBeTruthy();
  first.reply({ sent: 400, failed: 0, left: 600 });
  await waitFor(() => expect(screen.getByTestId("send-summary").textContent).toBe("Sent 1,000 invitations."));
  expect(m.invite.mock.calls.map((c) => c[2])).toEqual([false, true]);
  expect(screen.getByRole("status").textContent).toBe("");
});

it("stops when asked, says how many are left and keeps the keyboard's place", async () => {
  const first = held();
  m.remind.mockReturnValueOnce(first.promise);
  panel();
  fireEvent.click(screen.getByRole("button", { name: /Remind people/ }));
  const stop = await screen.findByRole("button", { name: "Stop sending" });
  stop.focus();
  fireEvent.click(stop);
  expect(await screen.findByRole("button", { name: "Stopping…" })).toBeTruthy();
  first.reply({ sent: 40, failed: 0, left: 1950, reminder: true, next: "n" });
  await waitFor(() => expect(screen.getByTestId("send-summary").textContent).toBe("Reminder sent to 40 people. 1,950 still to go."));
  expect(m.remind).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(document.activeElement?.id).toBe("send-status"));
});

it("still talks about reminders when the connection is lost part way", async () => {
  m.remind.mockResolvedValueOnce({ sent: 40, failed: 0, left: 5, reminder: true, next: "n" }).mockRejectedValueOnce(new Error("offline"));
  panel();
  fireEvent.click(screen.getByRole("button", { name: /Remind people/ }));
  await waitFor(() => expect(screen.getByTestId("send-summary").textContent).toBe("Reminder sent to 40 people."));
  expect(screen.getByRole("alert").textContent).toMatch(/may not have had a reminder/);
  expect(m.remind.mock.calls[1][2]).toBe("n");
});

it("lists only the first people who couldn't be added, outside the announced part", async () => {
  m.add.mockResolvedValue({ ok: true, added: 1, refused: Array.from({ length: 1200 }, (_, i) => ({ email: `p${i}@acme.test`, reason: "no group" })) });
  render(<AddPeopleForm assessmentId="a1" raters />);
  fireEvent.submit(screen.getByRole("button", { name: "Add people" }).closest("form")!);
  const list = await screen.findByTestId("add-refused");
  expect(list.children).toHaveLength(51);
  expect(list.lastElementChild!.textContent).toBe("and 1,150 more");
  expect(list.closest("[aria-live]")).toBeNull();
  expect(screen.getByTestId("add-summary").textContent).toContain("1,200 not added");
});
