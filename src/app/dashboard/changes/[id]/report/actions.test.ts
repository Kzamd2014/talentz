import { beforeEach, describe, expect, it, vi } from "vitest";
import * as reports from "@/lib/data/change-report";
import { DB, expectRedirect, ID, mockedFns, signIn, signOut } from "@/test/actions";
import { setReportMapAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/change-report", () => ({ setReportShowsMap: vi.fn() }));

const m = vi.mocked(reports);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("change report actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    await expectRedirect(setReportMapAction(ID, true), "/sign-in");
    for (const fn of mockedFns(reports)) expect(fn).not.toHaveBeenCalled();
  });

  it("turn the map on or off within the practitioner's organization", async () => {
    m.setReportShowsMap.mockResolvedValue(true);
    await expectRedirect(setReportMapAction(ID, true), `/dashboard/changes/${ID}/report?done=map-on`);
    expect(m.setReportShowsMap).toHaveBeenCalledWith(DB, "org-a", ID, true);
    // Only a real true turns it on.
    await expectRedirect(setReportMapAction(ID, "true" as unknown as boolean), `/dashboard/changes/${ID}/report?done=map-off`);
    expect(m.setReportShowsMap).toHaveBeenLastCalledWith(DB, "org-a", ID, false);

    m.setReportShowsMap.mockResolvedValue(false);
    expect(await setReportMapAction(ID, true)).toEqual({ error: "This change no longer exists." });
    expect(await setReportMapAction("nope", true)).toEqual({ error: "This change no longer exists." });
  });
});
