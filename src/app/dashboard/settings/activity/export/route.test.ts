import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import { DB, expectRedirect, PRACTITIONER, sessionMock, signIn, signOut } from "@/test/actions";
import { GET } from "./route";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", async (original) => ({ ...(await original<typeof import("@/lib/data/activity")>()), activityCsv: vi.fn(async () => "csv"), recordActivity: vi.fn() }));

const get = (query = "") => GET(new Request(`https://talentz.test/x${query}`));

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("downloading the activity log", () => {
  it("is for owners only", async () => {
    signOut();
    await expectRedirect(get(), "/sign-in");
    sessionMock.requirePractitioner.mockReset();
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    expect((await get()).status).toBe(403);
    expect(activity.activityCsv).not.toHaveBeenCalled();
    expect(activity.recordActivity).not.toHaveBeenCalled();
  });

  it("gives the owner's own organization's log for the days asked for, and notes the download", async () => {
    const response = await get("?from=2026-12-01&to=2026-12-25&org=org-b");
    expect(activity.activityCsv).toHaveBeenCalledWith(DB, "org-a", { from: "2026-12-01", to: "2026-12-25" });
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="talentz-activity-from-2026-12-01-to-2026-12-25.csv"');
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, PRACTITIONER, "activity_exported");
  });

  it("ignores days that aren't real, so nothing odd reaches the file name", async () => {
    const response = await get("?from=2026-02-31&to=%22x");
    expect(activity.activityCsv).toHaveBeenCalledWith(DB, "org-a", { from: null, to: null });
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="talentz-activity.csv"');
  });
});
