import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as retention from "@/lib/data/retention";
import { GET } from "./route";

vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/data/retention", () => ({ runRetention: vi.fn() }));

const run = vi.mocked(retention.runRetention);
const call = (auth?: string) => GET(new Request("https://talentz.test/api/retention", { headers: auth ? { authorization: auth } : {} }));

beforeEach(() => {
  vi.clearAllMocks();
  run.mockResolvedValue({ drafts: 1, invites: 2, comments: 3, plans: 0, reviews: 0, organizations: 4 });
});
afterEach(() => vi.unstubAllEnvs());

describe("the scheduled retention cleanup endpoint", () => {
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

  it("runs the cleanup with the right secret and reports only totals", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    const response = await call("Bearer s3cret-value");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, drafts: 1, invites: 2, comments: 3, plans: 0, reviews: 0, organizations: 4 });
    expect(run).toHaveBeenCalledTimes(1);
  });
});
