import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { checkDirectories } from "@/lib/data/directory-check";
import { recheckDomains } from "@/lib/data/domains";
import { runRetention } from "@/lib/data/retention";
import { startRetentionSchedule } from "./retention-schedule";

vi.mock("@/db", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/data/retention", () => ({ runRetention: vi.fn(async () => ({ drafts: 0, invites: 0, comments: 0 })) }));
vi.mock("@/lib/data/check-in-reminders", () => ({ runCheckInReminders: vi.fn(async () => ({ plans: 0, emails: 0, failed: 0 })) }));
vi.mock("@/lib/data/channels", () => ({ runChannelNotices: vi.fn(async () => ({ closingSoon: 0, closed: 0 })) }));
vi.mock("@/lib/data/directory-check", () => ({ checkDirectories: vi.fn(async () => ({ checked: 1, failed: 0 })) }));
vi.mock("@/lib/data/activity", () => ({ clearOldSignIns: vi.fn() }));
vi.mock("@/lib/data/domains", () => ({ recheckDomains: vi.fn(async () => ({ checked: 1, missing: 0, lapsed: 0 })) }));

vi.mock("@/lib/data/schedule", () => ({ runScheduledSurveys: vi.fn(async () => ({ opened: 0, emails: 0, failed: 0, notices: 0 })) }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("runs the cleanup every day, even when the directory check breaks, without logging why", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(checkDirectories).mockRejectedValue(new Error("ada@example.test"));
  startRetentionSchedule();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(checkDirectories).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(86_400_000);
  expect(runRetention).toHaveBeenCalledTimes(2);
  expect(checkDirectories).toHaveBeenCalledTimes(2);
  expect(recheckDomains).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(log.mock.calls)).not.toContain("ada@example.test");
});
