import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { getDirectoryNotice } from "@/lib/data/directory-check";
import { PRACTITIONER, sessionMock, signIn } from "@/test/actions";
import { DirectoryNotice } from "./directory-notice";

vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/directory-check", () => ({ getDirectoryNotice: vi.fn() }));
const notice = vi.mocked(getDirectoryNotice);
const show = async () => render(<div data-testid="here">{await DirectoryNotice()}</div>);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

it("tells an owner how many changes wait, with a link to review them", async () => {
  notice.mockResolvedValue({ kind: "review", people: 6 });
  await show();
  expect(screen.getByTestId("directory-notice").textContent).toContain("6 changes to your people list to review");
  expect(screen.getByRole("link").getAttribute("href")).toBe("/dashboard/settings/connections/people");
});

it("tells an owner to reconnect, and why", async () => {
  notice.mockResolvedValue({ kind: "reconnect", provider: "google" });
  await show();
  expect(screen.getByText(/Google Workspace/).textContent).toMatch(/no longer|ended/);
  expect(screen.getByRole("link", { name: /reconnect/ }).getAttribute("href")).toBe("/dashboard/settings/connections");
});

it("shows nothing to anyone else, and never breaks the page", async () => {
  sessionMock.requirePractitioner.mockResolvedValueOnce({ ...PRACTITIONER, role: "practitioner" });
  await show();
  expect(notice).not.toHaveBeenCalled();
  notice.mockRejectedValue(new Error("down"));
  await show();
  expect(screen.queryByTestId("directory-notice")).toBeNull();
});
