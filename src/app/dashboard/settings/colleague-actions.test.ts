import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as colleagues from "@/lib/data/colleagues";
import * as demo from "@/lib/demo";
import * as email from "@/lib/email";
import { DB, expectRedirect, form, ID, PRACTITIONER, sessionMock, signIn, signOut } from "@/test/actions";
import {
  cancelColleagueInviteAction,
  inviteColleagueAction,
  makeOwnerAction,
  removeColleagueAction,
} from "./colleague-actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/colleagues", () => ({
  COLLEAGUE_INVITE_DAYS: 7,
  inviteColleague: vi.fn(),
  cancelColleagueInvite: vi.fn(),
  removeColleague: vi.fn(),
  makeOwner: vi.fn(),
}));
vi.mock("@/lib/demo", () => ({ isDemo: vi.fn(() => false) }));
vi.mock("@/lib/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email")>()),
  sendEmail: vi.fn(),
}));
vi.mock("@/lib/invites/token", () => ({ colleagueInviteUrl: (t: string) => `https://talentz.test/join/${t}` }));

const m = {
  invite: vi.mocked(colleagues.inviteColleague),
  cancel: vi.mocked(colleagues.cancelColleagueInvite),
  remove: vi.mocked(colleagues.removeColleague),
  makeOwner: vi.mocked(colleagues.makeOwner),
  send: vi.mocked(email.sendEmail),
  isDemo: vi.mocked(demo.isDemo),
};
const dataFns = () => [m.invite, m.cancel, m.remove, m.makeOwner, m.send];
const calls = () => [
  inviteColleagueAction({}, form({ email: "sam@org-a.test" })),
  removeColleagueAction("user-b"),
  makeOwnerAction("user-b"),
  cancelColleagueInviteAction(ID),
];

beforeEach(() => {
  vi.clearAllMocks();
  m.isDemo.mockReturnValue(false);
  signIn();
});

describe("colleague actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    for (const call of calls()) await expectRedirect(call, "/sign-in");
    for (const fn of dataFns()) expect(fn).not.toHaveBeenCalled();
  });

  it("refuse members: only owners invite, remove or promote", async () => {
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    for (const call of calls()) expect(await call).toEqual({ error: "Only an owner of your organization can do this." });
    for (const fn of dataFns()) expect(fn).not.toHaveBeenCalled();
    expect(activity.recordActivity).not.toHaveBeenCalled();
  });

  it("are turned off in the demo", async () => {
    m.isDemo.mockReturnValue(true);
    for (const call of calls()) expect((await call).error).toMatch(/turned off in the demo/);
    for (const fn of dataFns()) expect(fn).not.toHaveBeenCalled();
  });

  it("invite a colleague to the owner's organization and email the link", async () => {
    m.invite.mockResolvedValue({ ok: true, token: "tok", email: "sam@org-a.test", orgName: "Org A", role: "practitioner" });
    const result = await inviteColleagueAction({}, form({ email: "Sam@Org-A.test", orgId: "org-b" }));
    expect(m.invite).toHaveBeenCalledWith(DB, "org-a", "user-a", "Sam@Org-A.test", "practitioner");
    expect(m.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: "sam@org-a.test", subject: "Join Org A on Talentz", text: expect.stringContaining("https://talentz.test/join/tok") }),
    );
    expect(result).toMatchObject({ ok: true, message: expect.stringContaining("sam@org-a.test") });
    expect(JSON.stringify(result)).not.toContain("tok");
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "colleague_invited", { colleagueEmail: "sam@org-a.test" });
  });

  it("invite a manager, with an email that says what a manager sees", async () => {
    m.invite.mockResolvedValue({ ok: true, token: "tok", email: "max@org-a.test", orgName: "Org A", role: "manager" });
    const result = await inviteColleagueAction({}, form({ email: "max@org-a.test", role: "manager" }));
    expect(m.invite).toHaveBeenCalledWith(DB, "org-a", "user-a", "max@org-a.test", "manager");
    expect(m.send).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringContaining("as a manager, to see results for your own teams") }));
    expect(result.ok).toBe(true);
    m.invite.mockResolvedValue({ ok: false, reason: "invalid-role" });
    expect((await inviteColleagueAction({}, form({ email: "max@org-a.test", role: "owner" }))).error).toMatch(/practitioner or manager/);
  });

  it("say plainly when someone already belongs to another organization", async () => {
    m.invite.mockResolvedValue({ ok: false, reason: "other-org" });
    const result = await inviteColleagueAction({}, form({ email: "kim@else.test" }));
    expect(result.error).toMatch(/already uses Talentz with another organization/);
    expect(m.send).not.toHaveBeenCalled();
  });

  it("report an email that couldn't be sent", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.invite.mockResolvedValue({ ok: true, token: "tok", email: "sam@org-a.test", orgName: "Org A", role: "practitioner" });
    m.send.mockRejectedValue(new Error("smtp down"));
    expect((await inviteColleagueAction({}, form({ email: "sam@org-a.test" }))).error).toMatch(/couldn't be sent/);
  });

  it("remove, promote and withdraw within the owner's organization", async () => {
    m.remove.mockResolvedValue("ok");
    m.makeOwner.mockResolvedValue("ok");
    m.cancel.mockResolvedValue("kim@org-a.test");
    expect(await removeColleagueAction("user-b")).toEqual({ ok: true });
    expect(m.remove).toHaveBeenCalledWith(DB, "org-a", "user-a", "user-b");
    expect(await makeOwnerAction("user-b")).toEqual({ ok: true });
    expect(m.makeOwner).toHaveBeenCalledWith(DB, "org-a", "user-a", "user-b");
    expect(await cancelColleagueInviteAction(ID)).toEqual({ ok: true });
    expect(m.cancel).toHaveBeenCalledWith(DB, "org-a", "user-a", ID);
    const recorded = vi.mocked(activity.recordActivity).mock.calls.map((c) => [c[2], c[3]]);
    expect(recorded).toEqual([
      ["colleague_removed", { colleagueId: "user-b" }],
      ["colleague_made_owner", { colleagueId: "user-b" }],
      ["colleague_invite_withdrawn", { colleagueEmail: "kim@org-a.test" }],
    ]);

    m.remove.mockResolvedValue("self");
    expect((await removeColleagueAction("user-a")).error).toMatch(/can't remove yourself/);
    m.remove.mockResolvedValue("last-owner");
    expect((await removeColleagueAction("user-b")).error).toMatch(/at least one owner/);
    m.makeOwner.mockResolvedValue("manager");
    expect((await makeOwnerAction("user-b")).error).toMatch(/Managers can't be made owners/);
    expect((await cancelColleagueInviteAction("x")).error).toMatch(/already used or withdrawn/);
  });
});
