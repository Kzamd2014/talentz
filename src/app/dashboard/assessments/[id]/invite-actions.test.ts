import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as assessments from "@/lib/data/assessments";
import * as channels from "@/lib/data/channels";
import * as invites from "@/lib/data/invites";
import * as demo from "@/lib/demo";
import * as email from "@/lib/email";
import { cacheMock, DB, expectRedirect, form, ID, mockedFns, OTHER_ID, signIn, signOut } from "@/test/actions";
import {
  addPeopleAction,
  changeStatusAction,
  copyLinksAction,
  removePersonAction,
  sendInvitationsAction,
  sendRemindersAction,
  setCloseDateAction,
} from "./invite-actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/assessments", () => ({ changeAssessmentStatus: vi.fn(), setCloseDate: vi.fn(), getAssessment: vi.fn(async () => ({ kind: "survey" })) }));
vi.mock("@/lib/data/feedback", () => ({ addRaters: vi.fn() }));
vi.mock("@/lib/data/channels", () => ({ postTeamMessage: vi.fn(), postClosedNotice: vi.fn(), resetChannelNotices: vi.fn() }));
vi.mock("@/lib/data/invites", () => ({
  addInvites: vi.fn(),
  issueFirstLinks: vi.fn(),
  issueReminderLinks: vi.fn(),
  removeUnsentInvite: vi.fn(),
}));
vi.mock("@/lib/demo", () => ({ isDemo: vi.fn(() => false) }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn(), surveyEmail: vi.fn((m: object) => m) }));
vi.mock("@/lib/invites/token", () => ({ surveyUrl: (t: string) => `https://talentz.test/s/${t}` }));

const m = {
  addInvites: vi.mocked(invites.addInvites),
  issueFirstLinks: vi.mocked(invites.issueFirstLinks),
  issueReminderLinks: vi.mocked(invites.issueReminderLinks),
  removeUnsentInvite: vi.mocked(invites.removeUnsentInvite),
  changeStatus: vi.mocked(assessments.changeAssessmentStatus),
  setCloseDate: vi.mocked(assessments.setCloseDate),
  sendEmail: vi.mocked(email.sendEmail),
  isDemo: vi.mocked(demo.isDemo),
};

const issued = {
  ok: true as const,
  assessmentName: "Ops pulse",
  language: "en" as const,
  also: [],
  ongoing: false,
  closeAt: null,
  links: [
    { id: "a", email: "a@acme.test", token: "tok-a" },
    { id: "b", email: "b@acme.test", token: "tok-b" },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  m.isDemo.mockReturnValue(false);
  signIn();
});

const allCalls = () => [
  addPeopleAction(ID, {}, form({ pasted: "a@acme.test" })),
  removePersonAction(ID, OTHER_ID),
  sendInvitationsAction(ID, "UTC"),
  copyLinksAction(ID),
  sendRemindersAction(ID, "UTC"),
  changeStatusAction(ID, "close"),
  setCloseDateAction(ID, ""),
];

describe("adding 360 raters", () => {
  it("uses addRaters for a 360, in the practitioner's organization, and explains who wasn't added", async () => {
    const feedback = await import("@/lib/data/feedback");
    vi.mocked(assessments.getAssessment).mockResolvedValueOnce({ kind: "feedback_360" } as never);
    vi.mocked(feedback.addRaters).mockResolvedValue({
      ok: true,
      added: 1,
      alreadyInvited: [],
      refused: [{ email: "kim@acme.test", reason: "subject" }, { email: "x@acme.test", reason: "group" }],
    });
    const result = await addPeopleAction(ID, {}, form({ pasted: "sam@acme.test, Manager\nkim@acme.test, Peer\nx@acme.test" }));
    expect(feedback.addRaters).toHaveBeenCalledWith(DB, "org-a", ID, expect.any(Array));
    expect(m.addInvites).not.toHaveBeenCalled();
    expect(result.refused).toEqual([
      { email: "kim@acme.test", reason: expect.stringMatching(/the person the 360 is about/) },
      { email: "x@acme.test", reason: expect.stringMatching(/needs a group/) },
    ]);
  });
});

describe("invite and status actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    for (const call of allCalls()) await expectRedirect(call, "/sign-in");
    for (const fn of [...mockedFns(invites), ...mockedFns(assessments), m.sendEmail]) expect(fn).not.toHaveBeenCalled();
  });

  it("refuse ids that aren't uuids before reading anything", async () => {
    expect(await addPeopleAction("x", {}, form({ pasted: "a@acme.test" }))).toEqual({ error: "This assessment no longer exists." });
    await removePersonAction(ID, "x");
    expect(await sendInvitationsAction("x", "UTC")).toMatchObject({ error: expect.any(String) });
    expect(await copyLinksAction("x")).toMatchObject({ error: expect.any(String) });
    expect(await sendRemindersAction("x", "UTC")).toMatchObject({ error: expect.any(String) });
    expect(await changeStatusAction("x", "open")).toMatchObject({ error: expect.any(String) });
    expect(await setCloseDateAction("x", "")).toMatchObject({ error: expect.any(String) });
    for (const fn of [...mockedFns(invites), ...mockedFns(assessments)]) expect(fn).not.toHaveBeenCalled();
  });

  it("add people to the practitioner's own organization's assessment", async () => {
    m.addInvites.mockResolvedValue({ ok: true, added: 2, alreadyInvited: [] });
    const result = await addPeopleAction(ID, {}, form({ pasted: "a@acme.test, Ops\nnot-an-email\nb@acme.test" }));
    expect(m.addInvites).toHaveBeenCalledWith(DB, "org-a", ID, [
      expect.objectContaining({ email: "a@acme.test", group: "Ops" }),
      expect.objectContaining({ email: "b@acme.test", group: null }),
    ]);
    expect(result).toMatchObject({ ok: true, added: 2, invalid: [expect.objectContaining({ line: 2 })] });
    expect(cacheMock.revalidatePath).toHaveBeenCalledWith(`/dashboard/assessments/${ID}/people`);

    m.addInvites.mockResolvedValue({ ok: false, reason: "closed" });
    expect((await addPeopleAction(ID, {}, form({ pasted: "a@acme.test" }))).error).toMatch(/closed/);
    expect(await addPeopleAction(ID, {}, form({ pasted: "  " }))).toEqual({ error: "Paste some email addresses or choose a CSV file." });
  });

  it("remove an unsent invite in the organization", async () => {
    await removePersonAction(ID, OTHER_ID);
    expect(m.removeUnsentInvite).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID);
  });

  it("email first links and report counts, never who failed", async () => {
    m.issueFirstLinks.mockResolvedValue(issued);
    m.sendEmail.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("smtp down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await sendInvitationsAction(ID, "America/Chicago");
    expect(m.issueFirstLinks).toHaveBeenCalledWith(DB, "org-a", ID);
    expect(result).toEqual({ sent: 1, failed: 1 });
    // The record says links were sent for the assessment, never to whom.
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "invitations_sent", { assessmentId: ID });
    expect(JSON.stringify(vi.mocked(activity.recordActivity).mock.calls)).not.toContain("acme.test");
    expect(m.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "a@acme.test", url: "https://talentz.test/s/tok-a", orgName: "Org A", timeZone: "America/Chicago" }));
  });

  it("never write an address to the server log when a reminder fails: it would show who hasn't answered", async () => {
    m.issueReminderLinks.mockResolvedValue({ ...issued, links: [issued.links[0]] });
    const refused = Object.assign(new Error("550 no mailbox a@acme.test"), { rejected: ["a@acme.test"] });
    m.sendEmail.mockRejectedValueOnce(refused);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendRemindersAction(ID, "UTC")).toMatchObject({ sent: 0, failed: 1 });
    expect(log).toHaveBeenCalled();
    const { inspect } = await import("node:util");
    expect(inspect(log.mock.calls, { depth: 9 })).not.toContain("acme.test");
  });

  it("send reminders through the organization's assessment", async () => {
    m.issueReminderLinks.mockResolvedValue({ ...issued, links: [issued.links[0]] });
    m.sendEmail.mockResolvedValue(undefined);
    expect(await sendRemindersAction(ID, "UTC")).toEqual({ sent: 1, failed: 0, reminder: true });
    expect(m.issueReminderLinks).toHaveBeenCalledWith(DB, "org-a", ID);
    expect(m.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ reminder: true }));
    expect(channels.postTeamMessage).toHaveBeenCalledWith(DB, "org-a", ID, "reminder", "UTC");
  });

  it("send no email in the demo, but still let people copy links", async () => {
    m.isDemo.mockReturnValue(true);
    expect((await sendInvitationsAction(ID, "UTC")).error).toMatch(/turned off in the demo/);
    expect((await sendRemindersAction(ID, "UTC")).error).toMatch(/turned off in the demo/);
    expect(m.issueFirstLinks).not.toHaveBeenCalled();
    m.issueFirstLinks.mockResolvedValue(issued);
    expect(await copyLinksAction(ID)).toEqual({
      links: [
        { email: "a@acme.test", url: "https://talentz.test/s/tok-a" },
        { email: "b@acme.test", url: "https://talentz.test/s/tok-b" },
      ],
    });
    expect(m.issueFirstLinks).toHaveBeenCalledWith(DB, "org-a", ID);
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it("never hand a practitioner people's links outside the demo", async () => {
    m.issueFirstLinks.mockResolvedValue(issued);
    const result = await copyLinksAction(ID);
    expect(result.links).toBeUndefined();
    expect(result.error).toMatch(/only be emailed/);
    expect(m.issueFirstLinks).not.toHaveBeenCalled();
  });

  it("explain why links can't be issued", async () => {
    m.isDemo.mockReturnValue(true);
    m.issueFirstLinks.mockResolvedValue({ ok: false, reason: "not-open" });
    expect((await copyLinksAction(ID)).error).toMatch(/Open the assessment first/);
    m.issueFirstLinks.mockResolvedValue({ ok: false, reason: "not-found" });
    m.isDemo.mockReturnValue(false);
    expect((await sendInvitationsAction(ID, "UTC")).error).toBe("This assessment no longer exists.");
  });

  it("open, close and reopen within the organization", async () => {
    m.changeStatus.mockResolvedValue("ok");
    expect(await changeStatusAction(ID, "close")).toEqual({});
    expect(m.changeStatus).toHaveBeenCalledWith(DB, "org-a", ID, "close");
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "assessment_closed", { assessmentId: ID });
    expect(channels.postClosedNotice).toHaveBeenCalledWith(DB, "org-a", ID);
    m.changeStatus.mockResolvedValue("no-questions");
    expect((await changeStatusAction(ID, "open")).error).toMatch(/at least one question/);
    expect(activity.recordActivity).toHaveBeenCalledTimes(1);
    m.changeStatus.mockResolvedValue("data-deleted");
    expect((await changeStatusAction(ID, "reopen")).error).toMatch(/can't be reopened.*How long data is kept/);
    m.changeStatus.mockResolvedValue("not-found");
    expect((await changeStatusAction(ID, "reopen")).error).toMatch(/no longer exists/);
    // Only a change that happened is posted about.
    expect(channels.postTeamMessage).not.toHaveBeenCalled();
    expect(channels.resetChannelNotices).not.toHaveBeenCalled();
  });

  it("post the opening message and reset notices on reopen, in the practitioner's time zone", async () => {
    m.changeStatus.mockResolvedValue("ok");
    await changeStatusAction(ID, "open", "Europe/London");
    expect(channels.postTeamMessage).toHaveBeenCalledWith(DB, "org-a", ID, "opening", "Europe/London");
    await changeStatusAction(ID, "reopen");
    expect(channels.resetChannelNotices).toHaveBeenCalledWith(DB, "org-a", ID);
    expect(channels.postClosedNotice).not.toHaveBeenCalled();
  });

  it("set a future close date, or clear it", async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    m.setCloseDate.mockResolvedValue("ok");
    expect(await setCloseDateAction(ID, future)).toEqual({});
    expect(m.setCloseDate).toHaveBeenCalledWith(DB, "org-a", ID, new Date(future));
    expect(await setCloseDateAction(ID, "")).toEqual({});
    expect(m.setCloseDate).toHaveBeenLastCalledWith(DB, "org-a", ID, null);
    expect((await setCloseDateAction(ID, "2020-01-01T00:00:00Z")).error).toMatch(/future/);
    expect((await setCloseDateAction(ID, "soon")).error).toMatch(/doesn't look right/);
    expect(m.setCloseDate).toHaveBeenCalledTimes(2);
    m.setCloseDate.mockResolvedValue("data-deleted");
    expect((await setCloseDateAction(ID, future)).error).toMatch(/can't be reopened/);
    m.setCloseDate.mockResolvedValue("not-found");
    expect((await setCloseDateAction(ID, future)).error).toMatch(/no longer exists/);
  });
});
