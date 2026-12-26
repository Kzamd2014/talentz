import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as assessments from "@/lib/data/assessments";
import * as channels from "@/lib/data/channels";
import * as invites from "@/lib/data/invites";
import * as sending from "@/lib/data/send-links";
import * as demo from "@/lib/demo";
import { cacheMock, DB, expectRedirect, form, ID, mockedFns, OTHER_ID, signIn, signOut } from "@/test/actions";
import {
  addFromPeopleListAction,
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
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn(), recordActivityOnce: vi.fn() }));
vi.mock("@/lib/data/assessments", () => ({ changeAssessmentStatus: vi.fn(), setCloseDate: vi.fn(), getAssessment: vi.fn(async () => ({ kind: "survey" })) }));
vi.mock("@/lib/data/invite-people", () => ({ peopleToInvite: vi.fn(async () => [{ email: "kim@acme.test", group: "Ops", line: 1 }]) }));
vi.mock("@/lib/data/feedback", () => ({ addRaters: vi.fn() }));
vi.mock("@/lib/data/channels", () => ({ postTeamMessage: vi.fn(), postClosedNotice: vi.fn(), resetChannelNotices: vi.fn() }));
vi.mock("@/lib/data/invites", () => ({
  addInvites: vi.fn(),
  issueFirstLinks: vi.fn(),
  removeUnsentInvite: vi.fn(),
}));
vi.mock("@/lib/demo", () => ({ isDemo: vi.fn(() => false) }));
vi.mock("@/lib/data/send-links", () => ({ sendFirstLinks: vi.fn(), sendReminders: vi.fn() }));
vi.mock("@/lib/invites/token", () => ({ surveyUrl: (t: string) => `https://talentz.test/s/${t}` }));

const m = {
  addInvites: vi.mocked(invites.addInvites),
  issueFirstLinks: vi.mocked(invites.issueFirstLinks),
  removeUnsentInvite: vi.mocked(invites.removeUnsentInvite),
  changeStatus: vi.mocked(assessments.changeAssessmentStatus),
  setCloseDate: vi.mocked(assessments.setCloseDate),
  sendFirstLinks: vi.mocked(sending.sendFirstLinks),
  sendReminders: vi.mocked(sending.sendReminders),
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
    { id: "a", email: "a@acme.test", token: "tok-a", previousHash: "old-a" },
    { id: "b", email: "b@acme.test", token: "tok-b", previousHash: "old-b" },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  m.isDemo.mockReturnValue(false);
  signIn();
});

const allCalls = () => [
  addPeopleAction(ID, {}, form({ pasted: "a@acme.test" })),
  addFromPeopleListAction(ID, {}, form({ team: "all" })),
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
    for (const fn of [...mockedFns(invites), ...mockedFns(assessments), ...mockedFns(sending)]) expect(fn).not.toHaveBeenCalled();
  });

  it("refuse ids that aren't uuids before reading anything", async () => {
    expect(await addPeopleAction("x", {}, form({ pasted: "a@acme.test" }))).toEqual({ error: "This assessment no longer exists." });
    await removePersonAction(ID, "x");
    expect(await sendInvitationsAction("x", "UTC")).toMatchObject({ error: expect.any(String) });
    expect(await copyLinksAction("x")).toMatchObject({ error: expect.any(String) });
    expect(await sendRemindersAction("x", "UTC")).toMatchObject({ error: expect.any(String) });
    expect(await changeStatusAction("x", "open")).toMatchObject({ error: expect.any(String) });
    expect(await setCloseDateAction("x", "")).toMatchObject({ error: expect.any(String) });
    for (const fn of [...mockedFns(invites), ...mockedFns(assessments), ...mockedFns(sending)]) expect(fn).not.toHaveBeenCalled();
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

  it("email first links a few seconds at a time, recording the send once and never to whom", async () => {
    m.sendFirstLinks.mockResolvedValue({ ok: true, sent: 40, failed: 1, left: 9, stopped: false });
    const before = Date.now();
    expect(await sendInvitationsAction(ID, "America/Chicago")).toEqual({ sent: 40, failed: 1, left: 9, stopped: false });
    expect(m.sendFirstLinks).toHaveBeenCalledWith(DB, "org-a", ID, { orgName: "Org A", timeZone: "America/Chicago", stopAt: expect.any(Number) });
    expect(m.sendFirstLinks.mock.calls[0][3].stopAt - before).toBeLessThanOrEqual(20_000);
    // The list is redrawn only at the end.
    expect(cacheMock.revalidatePath).not.toHaveBeenCalled();
    m.sendFirstLinks.mockResolvedValue({ ok: true, sent: 9, failed: 0, left: 0, stopped: false });
    await sendInvitationsAction(ID, "America/Chicago", true);
    expect(cacheMock.revalidatePath).toHaveBeenCalledWith(`/dashboard/assessments/${ID}/people`);
    expect(vi.mocked(activity.recordActivity).mock.calls).toEqual([[DB, expect.objectContaining({ orgId: "org-a" }), "invitations_sent", { assessmentId: ID }]]);
    // The browser says it is carrying on, so that is checked.
    expect(vi.mocked(activity.recordActivityOnce).mock.calls).toEqual([[DB, expect.objectContaining({ orgId: "org-a" }), "invitations_sent", { assessmentId: ID }]]);
  });

  it("send reminders through the organization's assessment, and carry on from the sealed place", async () => {
    m.sendReminders.mockResolvedValue({ ok: true, sent: 5, failed: 0, left: 3, stopped: false, next: "sealed" });
    expect(await sendRemindersAction(ID, "UTC")).toEqual({ sent: 5, failed: 0, left: 3, stopped: false, reminder: true, next: "sealed" });
    m.sendReminders.mockResolvedValue({ ok: true, sent: 3, failed: 0, left: 0, stopped: false, next: "sealed2" });
    expect(await sendRemindersAction(ID, "UTC", "sealed")).toEqual({ sent: 3, failed: 0, left: 0, stopped: false, reminder: true });
    expect(m.sendReminders).toHaveBeenLastCalledWith(DB, "org-a", ID, { orgName: "Org A", timeZone: "UTC", stopAt: expect.any(Number), from: "sealed" });
    expect(channels.postTeamMessage).toHaveBeenCalledTimes(1);
    expect(channels.postTeamMessage).toHaveBeenCalledWith(DB, "org-a", ID, "reminder", "UTC");
    expect(activity.recordActivity).toHaveBeenCalledTimes(1);
  });

  it("send no email in the demo, but still let people copy links", async () => {
    m.isDemo.mockReturnValue(true);
    expect((await sendInvitationsAction(ID, "UTC")).error).toMatch(/turned off in the demo/);
    expect((await sendRemindersAction(ID, "UTC")).error).toMatch(/turned off in the demo/);
    for (const fn of mockedFns(sending)) expect(fn).not.toHaveBeenCalled();
    m.issueFirstLinks.mockResolvedValue(issued);
    expect(await copyLinksAction(ID)).toEqual({
      links: [
        { email: "a@acme.test", url: "https://talentz.test/s/tok-a" },
        { email: "b@acme.test", url: "https://talentz.test/s/tok-b" },
      ],
    });
    expect(m.issueFirstLinks).toHaveBeenCalledWith(DB, "org-a", ID);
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
    m.sendFirstLinks.mockResolvedValue({ ok: false, reason: "not-found" });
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

describe("adding from the People list", () => {
  it("reads and adds in the practitioner's own organization, for one team or everyone", async () => {
    const { peopleToInvite } = await import("@/lib/data/invite-people");
    m.addInvites.mockResolvedValue({ ok: true, added: 1, alreadyInvited: [] });
    expect(await addFromPeopleListAction(ID, {}, form({ team: OTHER_ID, groups: "on" }))).toMatchObject({ ok: true, added: 1 });
    expect(peopleToInvite).toHaveBeenLastCalledWith(DB, "org-a", OTHER_ID, true);
    expect(m.addInvites).toHaveBeenCalledWith(DB, "org-a", ID, [{ email: "kim@acme.test", group: "Ops", line: 1 }]);
    await addFromPeopleListAction(ID, {}, form({ team: "all" }));
    expect(peopleToInvite).toHaveBeenLastCalledWith(DB, "org-a", null, false);
  });

  it("refuses made-up ids, 360s, ongoing surveys and an empty list", async () => {
    expect((await addFromPeopleListAction("x", {}, form({ team: "all" }))).error).toBeTruthy();
    expect((await addFromPeopleListAction(ID, {}, form({ team: "x" }))).error).toContain("Choose a team");
    vi.mocked(assessments.getAssessment).mockResolvedValueOnce({ kind: "feedback_360" } as never);
    expect((await addFromPeopleListAction(ID, {}, form({ team: "all" }))).error).toBeTruthy();
    vi.mocked(assessments.getAssessment).mockResolvedValueOnce({ kind: "survey", ongoing: true } as never);
    expect((await addFromPeopleListAction(ID, {}, form({ team: "all" }))).error).toBeTruthy();
    const { peopleToInvite } = await import("@/lib/data/invite-people");
    vi.mocked(peopleToInvite).mockResolvedValueOnce([]);
    expect((await addFromPeopleListAction(ID, {}, form({ team: "all" }))).error).toContain("nobody to add");
    expect(m.addInvites).not.toHaveBeenCalled();
  });
});
