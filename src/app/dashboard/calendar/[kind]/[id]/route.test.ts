import { beforeEach, describe, expect, it, vi } from "vitest";
import { practitionerEntry } from "@/lib/data/calendar";
import { DB, expectRedirect, ID, signIn, signOut } from "@/test/actions";
import { GET } from "./route";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/calendar", () => ({ practitionerEntry: vi.fn() }));

const get = (kind: string, id: string, query = "") =>
  GET(new Request(`https://talentz.test/dashboard/calendar/${kind}/${id}${query}`), { params: Promise.resolve({ kind, id }) });

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("a practitioner's calendar file", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(get("survey", ID), "/sign-in");
    expect(practitionerEntry).not.toHaveBeenCalled();
  });

  it("asks only for their own organization's date, in their time zone", async () => {
    vi.mocked(practitionerEntry).mockResolvedValue({ key: "k", on: "2026-12-31", title: "Survey closes", description: "" });
    const res = await get("survey", ID, "?tz=America/Chicago");
    expect(practitionerEntry).toHaveBeenCalledWith(DB, "org-a", "survey", ID, "America/Chicago");
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="survey.ics"');
    expect(await res.text()).toContain("DTSTART;VALUE=DATE:20261231");
  });

  it("is not found for anything else", async () => {
    vi.mocked(practitionerEntry).mockResolvedValue(null);
    expect((await get("survey", ID)).status).toBe(404);
    expect((await get("survey", "nope")).status).toBe(404);
    expect((await get("other", ID)).status).toBe(404);
    expect(practitionerEntry).toHaveBeenCalledTimes(1);
  });
});
