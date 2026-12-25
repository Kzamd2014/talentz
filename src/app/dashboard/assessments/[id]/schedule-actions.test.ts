// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveSchedule, stopSchedule } from "@/lib/data/schedule";
import { addMonths, isoDay } from "@/lib/dev-plans/check-ins";
import { DB, ID, PRACTITIONER, signIn, signOut } from "@/test/actions";
import { saveScheduleAction, stopScheduleAction } from "./schedule-actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/schedule", () => ({ saveSchedule: vi.fn(), stopSchedule: vi.fn() }));

const opensOn = addMonths(isoDay(new Date()), 1);
const form = (over: Record<string, string> = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ everyMonths: "1", opensOn, openDays: "7", samePeople: "yes", ...over })) f.set(k, v);
  return f;
};

describe("setting up a repeating survey", () => {
  beforeEach(() => {
    signIn();
    vi.mocked(saveSchedule).mockReset().mockResolvedValue({ ok: true, id: ID });
    vi.mocked(stopSchedule).mockReset().mockResolvedValue(true);
  });

  it("needs sign-in", async () => {
    signOut();
    await expect(saveScheduleAction(ID, {}, form())).rejects.toThrow("/sign-in");
    await expect(stopScheduleAction(ID)).rejects.toThrow("/sign-in");
    expect(saveSchedule).not.toHaveBeenCalled();
    expect(stopSchedule).not.toHaveBeenCalled();
  });

  it("saves and stops in the practitioner's own organization", async () => {
    expect(await saveScheduleAction(ID, {}, form())).toEqual({ message: "Saved." });
    expect(saveSchedule).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID, { everyMonths: 1, opensOn, openDays: 7, samePeople: true });
    expect(await stopScheduleAction(ID)).toEqual({ message: "Stopped." });
    expect(stopSchedule).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID);
  });

  it("refuses a bad id or bad choices without saving, and says why a survey can't repeat", async () => {
    expect((await saveScheduleAction("nope", {}, form())).error).toBeTruthy();
    expect((await stopScheduleAction("nope")).error).toBeTruthy();
    expect((await saveScheduleAction(ID, {}, form({ opensOn: "2020-01-01" }))).fieldErrors?.opensOn).toMatch(/after today/);
    expect(saveSchedule).not.toHaveBeenCalled();
    vi.mocked(saveSchedule).mockResolvedValue({ ok: false, reason: "newer-round" });
    expect((await saveScheduleAction(ID, {}, form())).error).toMatch(/newer round/);
    vi.mocked(stopSchedule).mockResolvedValue(false);
    expect((await stopScheduleAction(ID)).error).toMatch(/Reload/);
  });
});
