import { beforeEach, describe, expect, it, vi } from "vitest";
import * as feedback from "@/lib/data/feedback";
import * as pseudonyms from "@/lib/data/pseudonyms";
import * as demo from "@/lib/demo";
import * as email from "@/lib/email";
import { DB, expectRedirect, ID, OTHER_ID, PRACTITIONER, sessionMock, signIn, signOut } from "@/test/actions";
import * as report from "@/lib/data/feedback-report";
import * as drafts from "@/lib/data/ai-drafts";
import { addGoalFrom360Action, decideSuggestionAction, draft360SummaryAction, sendSubjectLinkAction } from "./feedback-actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/feedback", () => ({ issueSubjectLink: vi.fn(), decideSuggestion: vi.fn() }));
vi.mock("@/lib/data/feedback-report", () => ({ addGoalFrom360: vi.fn() }));
vi.mock("@/lib/data/ai-drafts", () => ({ draft360Summary: vi.fn() }));
vi.mock("@/lib/data/pseudonyms", () => ({ isPseudonymous: vi.fn(async () => false) }));
vi.mock("@/lib/demo", () => ({ isDemo: vi.fn(() => false) }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn(), feedbackLinkEmail: vi.fn((m: object) => m) }));
vi.mock("@/lib/invites/token", () => ({ feedbackUrl: (t: string) => `https://talentz.test/f/${t}` }));

const m = vi.mocked(feedback);
const LINK = { ok: true as const, token: "tok", email: "kim@org-a.test", name: "Kim Lee", code: "P-1234", orgName: "Org A" };

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("360 actions", () => {
  it("need a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(sendSubjectLinkAction(ID, "email"), "/sign-in");
    await expectRedirect(decideSuggestionAction(ID, OTHER_ID, true), "/sign-in");
    expect(m.issueSubjectLink).not.toHaveBeenCalled();
    expect(m.decideSuggestion).not.toHaveBeenCalled();
  });

  it("email the person their own link, in the practitioner's organization", async () => {
    m.issueSubjectLink.mockResolvedValue(LINK);
    expect(await sendSubjectLinkAction(ID, "email")).toEqual({ message: expect.stringContaining("kim@org-a.test") });
    expect(m.issueSubjectLink).toHaveBeenCalledWith(DB, "org-a", ID);
    expect(email.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "kim@org-a.test", url: "https://talentz.test/f/tok" }));
    expect(await sendSubjectLinkAction(ID, "copy")).toEqual({ url: "https://talentz.test/f/tok", message: expect.any(String) });
  });

  it("send no email in the demo, and only owners make links in pseudonymous mode", async () => {
    vi.mocked(demo.isDemo).mockReturnValueOnce(true);
    expect(await sendSubjectLinkAction(ID, "email")).toEqual({ error: expect.stringMatching(/demo/) });
    vi.mocked(pseudonyms.isPseudonymous).mockResolvedValueOnce(true);
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    expect(await sendSubjectLinkAction(ID, "copy")).toEqual({ error: expect.stringMatching(/only an owner/) });
    expect(m.issueSubjectLink).not.toHaveBeenCalled();
  });

  it("record a reveal under the code when an owner makes a link in pseudonymous mode", async () => {
    const activity = await import("@/lib/data/activity");
    m.issueSubjectLink.mockResolvedValue(LINK);
    vi.mocked(pseudonyms.isPseudonymous).mockResolvedValueOnce(true);
    expect(await sendSubjectLinkAction(ID, "email")).toEqual({ message: expect.stringContaining("them") });
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, PRACTITIONER, "name_revealed", { code: "P-1234" });
  });

  it("approve or decline a suggestion", async () => {
    m.decideSuggestion.mockResolvedValue({ ok: true, added: true });
    expect(await decideSuggestionAction(ID, OTHER_ID, true)).toEqual({ message: expect.stringMatching(/Added/) });
    expect(m.decideSuggestion).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID, true);
    await decideSuggestionAction(ID, OTHER_ID, "yes" as unknown as boolean);
    expect(m.decideSuggestion).toHaveBeenLastCalledWith(DB, "org-a", ID, OTHER_ID, false);
    expect(await decideSuggestionAction(ID, "nope", true)).toEqual({ error: expect.any(String) });
  });
});

describe("addGoalFrom360Action", () => {
  it("adds to the person's plan for the practitioner's own organization, starting one if needed", async () => {
    vi.mocked(report.addGoalFrom360).mockResolvedValue({ ok: true, added: true });
    expect(await addGoalFrom360Action(ID, OTHER_ID)).toEqual({ message: expect.stringContaining("Added") });
    expect(report.addGoalFrom360).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID, OTHER_ID, { createPlan: true });
  });

  it("refuses bad ids and says when the report isn't ready", async () => {
    expect(await addGoalFrom360Action("nope", OTHER_ID)).toEqual({ error: expect.any(String) });
    expect(report.addGoalFrom360).not.toHaveBeenCalled();
    vi.mocked(report.addGoalFrom360).mockResolvedValue({ ok: false, reason: "not-ready" });
    expect(await addGoalFrom360Action(ID, OTHER_ID)).toEqual({ error: expect.stringContaining("isn't ready") });
  });

  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(addGoalFrom360Action(ID, OTHER_ID), "/sign-in");
    expect(report.addGoalFrom360).not.toHaveBeenCalled();
  });
});

describe("draft360SummaryAction", () => {
  const d = vi.mocked(drafts.draft360Summary);

  it("needs a signed-in practitioner and a real id", async () => {
    signOut();
    await expectRedirect(draft360SummaryAction(ID), "/sign-in");
    signIn();
    expect((await draft360SummaryAction("nope")).error).toBeTruthy();
    expect(d).not.toHaveBeenCalled();
  });

  it("drafts for the practitioner's organization and explains when the report isn't ready", async () => {
    d.mockResolvedValueOnce({ ok: true, source: "bundled", paragraphs: ["One."] });
    expect(await draft360SummaryAction(ID)).toEqual({ paragraphs: ["One."], source: "bundled", notice: undefined });
    expect(d).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID);
    d.mockResolvedValueOnce({ ok: false, reason: "not-ready" });
    expect(await draft360SummaryAction(ID)).toEqual({ error: "The report isn't ready yet." });
  });
});
