import { beforeEach, describe, expect, it, vi } from "vitest";
import * as channels from "@/lib/data/channels";
import { DB, expectRedirect, ID, signIn, signOut } from "@/test/actions";
import { previewChannelAction, setChannelRemindersAction } from "./channel-actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/channels", () => ({ setChannelReminders: vi.fn(), previewTeamMessage: vi.fn() }));

const setReminders = vi.mocked(channels.setChannelReminders);
const preview = vi.mocked(channels.previewTeamMessage);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("team channel actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    await expectRedirect(setChannelRemindersAction(ID, true), "/sign-in");
    await expectRedirect(previewChannelAction(ID, "UTC"), "/sign-in");
    expect(setReminders).not.toHaveBeenCalled();
    expect(preview).not.toHaveBeenCalled();
  });

  it("turn reminders on or off for the organization's own survey", async () => {
    setReminders.mockResolvedValue(true);
    expect(await setChannelRemindersAction(ID, true)).toEqual({});
    expect(setReminders).toHaveBeenCalledWith(DB, "org-a", ID, true);
    await setChannelRemindersAction(ID, "yes" as unknown as boolean);
    expect(setReminders).toHaveBeenLastCalledWith(DB, "org-a", ID, false);
    setReminders.mockResolvedValue(false);
    expect((await setChannelRemindersAction(ID, true)).error).toMatch(/no longer exists/);
    expect((await setChannelRemindersAction("x", true)).error).toMatch(/no longer exists/);
  });

  it("preview the three messages in the practitioner's time zone", async () => {
    preview.mockImplementation(async (_db, _org, _id, kind) => `text for ${kind}`);
    const result = await previewChannelAction(ID, "Europe/London");
    expect(result.messages?.map((m) => m.text)).toEqual(["text for opening", "text for reminder", "text for closing-soon"]);
    expect(preview).toHaveBeenCalledWith(DB, "org-a", ID, "opening", "Europe/London");
    preview.mockResolvedValue(null);
    expect((await previewChannelAction(ID, "UTC")).error).toMatch(/no longer exists/);
  });
});
