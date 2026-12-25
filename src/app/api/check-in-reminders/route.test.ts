import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as channels from "@/lib/data/channels";
import * as reminders from "@/lib/data/check-in-reminders";
import * as directories from "@/lib/data/directory-check";
import * as domains from "@/lib/data/domains";
import { GET } from "./route";

vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/data/check-in-reminders", () => ({ runCheckInReminders: vi.fn() }));
vi.mock("@/lib/data/channels", () => ({ runChannelNotices: vi.fn(async () => ({ closingSoon: 1, closed: 0 })) }));

vi.mock("@/lib/data/directory-check", () => ({ checkDirectories: vi.fn(async () => ({ checked: 2, failed: 1 })) }));

vi.mock("@/lib/data/activity", () => ({ clearOldSignIns: vi.fn() }));
vi.mock("@/lib/data/domains", () => ({ recheckDomains: vi.fn(async () => ({ checked: 3, missing: 1, lapsed: 0 })) }));

vi.mock("@/lib/data/schedule", () => ({ runScheduledSurveys: vi.fn(async () => ({ opened: 1, emails: 9, failed: 0, notices: 2 })) }));

const run = vi.mocked(reminders.runCheckInReminders);
const call = (auth?: string) => GET(new Request("https://talentz.test/api/check-in-reminders", { headers: auth ? { authorization: auth } : {} }));

beforeEach(() => {
  vi.clearAllMocks();
  run.mockResolvedValue({ plans: 2, emails: 5, failed: 0 });
});
afterEach(() => vi.unstubAllEnvs());

describe("the scheduled check-in reminders endpoint", () => {
  it("does nothing without CRON_SECRET set", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(404);
    expect(run).not.toHaveBeenCalled();
    expect(channels.runChannelNotices).not.toHaveBeenCalled();
  });

  it("refuses a missing or wrong secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong-value")).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("sends the reminders with the right secret and reports only totals", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    const response = await call("Bearer s3cret-value");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, plans: 2, emails: 5, failed: 0, channel: { closingSoon: 1, closed: 0 }, surveys: { opened: 1, emails: 9, failed: 0, notices: 2 }, domains: { checked: 3, missing: 1, lapsed: 0 }, directories: { checked: 2, failed: 1 } });
    expect(run).toHaveBeenCalledTimes(1);
    expect(channels.runChannelNotices).toHaveBeenCalledTimes(1);
  });

  it("still answers when the directory check breaks, and checks directories even when reminders break", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(directories.checkDirectories).mockRejectedValueOnce(new Error("ada@example.test"));
    const response = await call("Bearer s3cret-value");
    expect(await response.json()).toMatchObject({ ok: true, plans: 2, directories: { checked: 0, failed: 0 } });
    expect(JSON.stringify(log.mock.calls)).not.toContain("ada@example.test");
    log.mockRestore();

    run.mockRejectedValueOnce(new Error("mail down"));
    await expect(call("Bearer s3cret-value")).rejects.toThrow("mail down");
    expect(directories.checkDirectories).toHaveBeenCalledTimes(2);
    expect(domains.recheckDomains).toHaveBeenCalledTimes(2);
  });
});
