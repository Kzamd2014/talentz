import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordActivity } from "@/lib/data/activity";
import { finishConnection } from "@/lib/data/directory";
import * as demo from "@/lib/demo";
import { DB, expectRedirect, PRACTITIONER, sessionMock, signIn, signOut } from "@/test/actions";
import { GET } from "./route";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/directory", () => ({ finishConnection: vi.fn() }));
vi.mock("@/lib/demo", () => ({ isDemo: vi.fn(() => false) }));

const finish = vi.mocked(finishConnection);
const back = (provider: string, query: string) =>
  GET(new Request(`https://talentz.test/dashboard/settings/connections/callback/${provider}?${query}`), { params: Promise.resolve({ provider }) });
const page = (result: string) => `/dashboard/settings/connections?result=${result}`;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(demo.isDemo).mockReturnValue(false);
  signIn();
});

describe("coming back from Microsoft or Google", () => {
  it("needs a signed-in owner, outside the demo", async () => {
    signOut();
    await expectRedirect(back("google", "state=s&code=c"), "/sign-in");
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    await expectRedirect(back("google", "state=s&code=c"), page("expired"));
    signIn();
    vi.mocked(demo.isDemo).mockReturnValue(true);
    await expectRedirect(back("google", "state=s&code=c"), page("expired"));
    expect(finish).not.toHaveBeenCalled();
  });

  it("finishes for the signed-in owner and notes the provider only", async () => {
    finish.mockResolvedValue({ ok: true });
    await expectRedirect(back("google", "state=s&code=c&orgId=org-b"), page("connected"));
    expect(finish).toHaveBeenCalledWith(DB, { userId: "user-a", orgId: "org-a" }, { provider: "google", state: "s", code: "c" });
    expect(recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "directory_connected", { text: "Google Workspace" });
  });

  it("passes on only our own reason, never the provider's words", async () => {
    finish.mockResolvedValue({ ok: false, reason: "declined" });
    await expectRedirect(back("microsoft", "state=s&error=access_denied&error_description=AADSTS90094+secret&code=c"), page("declined"));
    // An error with a code beside it is still an error.
    expect(finish).toHaveBeenCalledWith(DB, expect.anything(), { provider: "microsoft", state: "s", code: null });
    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("refuses a provider it doesn't know", async () => {
    await expectRedirect(back("github", "state=s&code=c"), page("expired"));
    expect(finish).not.toHaveBeenCalled();
  });
});
