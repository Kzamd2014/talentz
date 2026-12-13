import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as reminders from "@/lib/data/check-in-reminders";
import { GET } from "./route";

vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/data/check-in-reminders", () => ({ runCheckInReminders: vi.fn() }));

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
    expect(await response.json()).toEqual({ ok: true, plans: 2, emails: 5, failed: 0 });
    expect(run).toHaveBeenCalledTimes(1);
  });
});
