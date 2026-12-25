import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordActivity } from "@/lib/data/activity";
import { disconnectDirectory, startConnection } from "@/lib/data/directory";
import { connectDemoDirectory } from "@/lib/data/directory-demo";
import * as demo from "@/lib/demo";
import { DB, expectRedirect, form, PRACTITIONER, sessionMock, signIn, signOut } from "@/test/actions";
import { disconnectDirectoryAction, startConnectionAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/directory", () => ({ startConnection: vi.fn(), disconnectDirectory: vi.fn() }));
vi.mock("@/lib/data/directory-demo", () => ({ connectDemoDirectory: vi.fn(async () => true) }));
vi.mock("@/lib/demo", () => ({ isDemo: vi.fn(() => false) }));

const start = vi.mocked(startConnection);
const disconnect = vi.mocked(disconnectDirectory);
const ONLY_OWNERS = "Only an owner of your organization can do this.";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(demo.isDemo).mockReturnValue(false);
  signIn();
});

describe("starting a connection", () => {
  it("needs a signed-in owner", async () => {
    signOut();
    await expectRedirect(startConnectionAction({}, form({ provider: "google" })), "/sign-in");
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    expect(await startConnectionAction({}, form({ provider: "google" }))).toEqual({ error: ONLY_OWNERS });
    vi.mocked(demo.isDemo).mockReturnValue(true);
    expect(await startConnectionAction({}, form({}))).toEqual({ error: ONLY_OWNERS });
    expect(start).not.toHaveBeenCalled();
    expect(connectDemoDirectory).not.toHaveBeenCalled();
  });

  it("connects the made-up directory in the demo, and never starts a real one", async () => {
    vi.mocked(demo.isDemo).mockReturnValue(true);
    await expectRedirect(startConnectionAction({}, form({ provider: "google" })), "/dashboard/settings/connections?result=connected");
    expect(connectDemoDirectory).toHaveBeenCalledWith(DB, { userId: "user-a", orgId: "org-a" });
    expect(recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "directory_connected", { text: "the made-up staff directory" });
    expect(start).not.toHaveBeenCalled();
  });

  it("sends the owner to the provider, for their own organization", async () => {
    start.mockResolvedValue("https://accounts.google.com/x");
    await expectRedirect(startConnectionAction({}, form({ provider: "google", orgId: "org-b" })), "https://accounts.google.com/x");
    expect(start).toHaveBeenCalledWith(DB, { userId: "user-a", orgId: "org-a" }, "google");
  });

  it("says so when the provider isn't one, or isn't set up", async () => {
    start.mockResolvedValue(null);
    expect((await startConnectionAction({}, form({ provider: "google" }))).error).toMatch(/isn't set up/);
    expect((await startConnectionAction({}, form({ provider: "github" }))).error).toMatch(/isn't set up/);
    expect(start).toHaveBeenCalledTimes(1);
  });
});

describe("disconnecting", () => {
  it("needs a signed-in owner", async () => {
    signOut();
    await expectRedirect(disconnectDirectoryAction(), "/sign-in");
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    expect(await disconnectDirectoryAction()).toEqual({ error: ONLY_OWNERS });
    expect(disconnect).not.toHaveBeenCalled();
  });

  it("disconnects their own organization and notes it once", async () => {
    disconnect.mockResolvedValueOnce("google").mockResolvedValueOnce(null);
    expect(await disconnectDirectoryAction()).toEqual({});
    expect(disconnect).toHaveBeenCalledWith(DB, "org-a");
    expect(recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "directory_disconnected", { text: "Google Workspace" });
    await disconnectDirectoryAction();
    expect(recordActivity).toHaveBeenCalledTimes(1);
  });
});
