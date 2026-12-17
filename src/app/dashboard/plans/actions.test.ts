import { beforeEach, describe, expect, it, vi } from "vitest";
import * as checkIns from "@/lib/data/check-ins";
import * as plans from "@/lib/data/dev-plans";
import * as suggestions from "@/lib/data/suggestions";
import * as drafts from "@/lib/data/ai-drafts";
import * as demo from "@/lib/demo";
import * as email from "@/lib/email";
import * as pseudonyms from "@/lib/data/pseudonyms";
import { DB, expectRedirect, form, ID, mockedFns, OTHER_ID, PRACTITIONER, sessionMock, signIn, signOut } from "@/test/actions";
import {
  addActionAction,
  addGoalAction,
  addNoteAction,
  addSuggestedActionAction,
  createPlanAction,
  deleteActionAction,
  deleteCheckInAction,
  deleteGoalAction,
  deletePlanAction,
  recordCheckInAction,
  sendPlanLinkAction,
  setPlanStatusAction,
  setRhythmAction,
  suggestActionsAction,
  updateActionAction,
  updateGoalAction,
  updatePlanAction,
  nextStepSuggestionsAction,
} from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/data/pseudonyms", () => ({ isPseudonymous: vi.fn(async () => false) }));
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/demo", () => ({ isDemo: vi.fn(() => false) }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn(), planLinkEmail: vi.fn((o: object) => ({ ...o, subject: "s", text: "t", html: "h" })) }));
vi.mock("@/lib/data/dev-plans", () => ({
  NOTE_MAX: 2000,
  addAction: vi.fn(),
  addGoal: vi.fn(),
  addPractitionerNote: vi.fn(),
  issuePlanLink: vi.fn(),
  createPlan: vi.fn(),
  deleteAction: vi.fn(),
  deleteGoal: vi.fn(),
  deletePlan: vi.fn(),
  setPlanStatus: vi.fn(),
  updateAction: vi.fn(),
  updateGoal: vi.fn(),
  updatePlan: vi.fn(),
}));

vi.mock("@/lib/data/check-ins", () => ({ setCheckInRhythm: vi.fn(), recordCheckIn: vi.fn(), deleteCheckIn: vi.fn() }));

const m = vi.mocked(plans);
const c = vi.mocked(checkIns);
vi.mock("@/lib/data/suggestions", () => ({ suggestActions: vi.fn() }));
vi.mock("@/lib/data/ai-drafts", () => ({ suggestForNextStep: vi.fn() }));
const sg = vi.mocked(suggestions);
const today = new Date().toISOString().slice(0, 10);
const planForm = (extra: Record<string, string> = {}) => form({ title: "Growth plan", reviewOn: "2027-03-31", ...extra });
const goalForm = (extra: Record<string, string> = {}) =>
  form({ competency: "Coaching", customCompetency: "", currentLevel: "2", targetLevel: "4", why: "New team", ...extra });
const actionForm = (extra: Record<string, string> = {}) => form({ text: "Shadow a lead", kind: "with_others", dueOn: "", status: "not_started", ...extra });

const calls = () => [
  createPlanAction(ID, {}, planForm()),
  updatePlanAction(ID, {}, planForm()),
  setPlanStatusAction(ID, "close"),
  deletePlanAction(ID),
  addGoalAction(ID, {}, goalForm()),
  updateGoalAction(ID, OTHER_ID, {}, goalForm()),
  deleteGoalAction(ID, OTHER_ID),
  addActionAction(ID, OTHER_ID, {}, actionForm()),
  updateActionAction(ID, OTHER_ID, {}, actionForm()),
  deleteActionAction(ID, OTHER_ID),
  sendPlanLinkAction(ID, "email"),
  addNoteAction(ID, {}, form({ text: "Hi" })),
  setRhythmAction(ID, {}, form({ rhythm: "monthly" })),
  recordCheckInAction(ID, [OTHER_ID], {}, form({ heldOn: today, note: "", [`level-${OTHER_ID}`]: "3" })),
  deleteCheckInAction(ID, OTHER_ID),
  suggestActionsAction(ID, OTHER_ID),
  addSuggestedActionAction(ID, OTHER_ID, { text: "Coach", kind: "learning" }),
];

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("development plan actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    for (const call of calls()) await expectRedirect(call, "/sign-in");
    for (const fn of [...mockedFns(m), ...mockedFns(c), ...mockedFns(sg)]) expect(fn).not.toHaveBeenCalled();
    expect(email.sendEmail).not.toHaveBeenCalled();
  });

  it("don't run for managers", async () => {
    sessionMock.requirePractitioner.mockReset();
    sessionMock.requirePractitioner.mockImplementation(async () => {
      const { navigationMock } = await import("@/test/actions");
      return navigationMock.redirect("/manager");
    });
    for (const call of calls()) await expectRedirect(call, "/manager");
    for (const fn of [...mockedFns(m), ...mockedFns(c), ...mockedFns(sg)]) expect(fn).not.toHaveBeenCalled();
  });

  it("start a plan in the practitioner's organization and open it", async () => {
    m.createPlan.mockResolvedValue(OTHER_ID);
    await expectRedirect(createPlanAction(ID, {}, planForm({ orgId: "org-b" })), `/dashboard/plans/${OTHER_ID}`);
    expect(m.createPlan).toHaveBeenCalledWith(DB, "org-a", ID, { title: "Growth plan", reviewOn: "2027-03-31" });
    m.createPlan.mockResolvedValue(null);
    expect((await createPlanAction(ID, {}, planForm())).error).toMatch(/no longer on the list/);
    expect((await createPlanAction("nope", {}, planForm())).error).toMatch(/no longer on the list/);
    const refused = await createPlanAction(ID, {}, planForm({ title: "" }));
    expect(refused.fieldErrors?.title).toBe("Give the plan a title.");
    expect(refused.values).toEqual({ title: "", reviewOn: "2027-03-31" });
  });

  it("refuse changes to a closed plan with a plain reason", async () => {
    m.updatePlan.mockResolvedValue({ ok: false, reason: "closed" });
    expect((await updatePlanAction(ID, {}, planForm())).error).toBe("This plan is closed. Reopen it to make changes.");
    m.addGoal.mockResolvedValue({ ok: false, reason: "closed" });
    expect((await addGoalAction(ID, {}, goalForm())).error).toMatch(/closed/);
    m.deleteAction.mockResolvedValue({ ok: false, reason: "not-found" });
    expect((await deleteActionAction(ID, OTHER_ID)).error).toMatch(/no longer exists/);
  });

  it("add and change goals and actions, passing only the org from the session", async () => {
    m.addGoal.mockResolvedValue({ ok: true });
    expect(await addGoalAction(ID, {}, goalForm({ competency: "own", customCompetency: "Negotiation" }))).toEqual({ message: "Negotiation was added." });
    expect(m.addGoal).toHaveBeenCalledWith(DB, "org-a", ID, { competency: "Negotiation", currentLevel: 2, targetLevel: 4, why: "New team" });
    m.updateGoal.mockResolvedValue({ ok: true });
    expect(await updateGoalAction(ID, OTHER_ID, {}, goalForm())).toEqual({ message: "Goal saved." });
    expect(m.updateGoal).toHaveBeenCalledWith(DB, "org-a", OTHER_ID, expect.objectContaining({ competency: "Coaching" }));
    m.addAction.mockResolvedValue({ ok: true });
    expect(await addActionAction(ID, OTHER_ID, {}, actionForm())).toEqual({ message: '"Shadow a lead" was added.' });
    expect(m.addAction).toHaveBeenCalledWith(DB, "org-a", OTHER_ID, { text: "Shadow a lead", kind: "with_others", dueOn: null, status: "not_started" });
    expect((await updateActionAction(ID, OTHER_ID, {}, actionForm({ kind: "" }))).fieldErrors?.kind).toMatch(/kind/);
    expect(m.updateAction).not.toHaveBeenCalled();
  });

  it("close, reopen and delete a plan", async () => {
    m.setPlanStatus.mockResolvedValue("ok");
    expect(await setPlanStatusAction(ID, "close")).toEqual({});
    expect(m.setPlanStatus).toHaveBeenCalledWith(DB, "org-a", ID, "close");
    m.setPlanStatus.mockResolvedValue("not-allowed");
    expect((await setPlanStatusAction(ID, "reopen")).error).toMatch(/can't be done/);
    expect((await setPlanStatusAction(ID, "delete" as "close")).error).toMatch(/no longer exists/);
    m.deletePlan.mockResolvedValue(ID);
    await expectRedirect(deletePlanAction(ID), "/dashboard/plans?done=plan-deleted");
    m.deletePlan.mockResolvedValue(null);
    expect((await deletePlanAction(ID)).error).toMatch(/no longer exists/);
  });

  it("in pseudonymous mode, only an owner makes a link, and the message doesn't show the email", async () => {
    vi.mocked(demo.isDemo).mockReturnValue(false);
    vi.mocked(pseudonyms.isPseudonymous).mockResolvedValue(true);
    try {
      m.issuePlanLink.mockResolvedValue({ ok: true, token: "t".repeat(43), email: "kim@org-a.test", name: "Kim", orgName: "Org A" });
      sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
      m.issuePlanLink.mockClear();
      expect((await sendPlanLinkAction(ID, "copy")).error).toMatch(/only an owner/);
      expect((await sendPlanLinkAction(ID, "email")).error).toMatch(/only an owner/);
      expect(m.issuePlanLink).not.toHaveBeenCalled();
      sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "owner" });
      expect((await sendPlanLinkAction(ID, "email")).message).toBe("A new link was emailed to them. Any earlier link no longer works.");
    } finally {
      vi.mocked(pseudonyms.isPseudonymous).mockResolvedValue(false);
      signIn();
    }
  });

  it("email the person a new link, or make one to copy; never email in the demo", async () => {
    vi.mocked(demo.isDemo).mockReturnValue(false);
    m.issuePlanLink.mockResolvedValue({ ok: true, token: "t".repeat(43), email: "kim@org-a.test", name: "Kim", orgName: "Org A" });
    expect(await sendPlanLinkAction(ID, "email")).toEqual({ message: "A new link was emailed to kim@org-a.test. Any earlier link no longer works." });
    expect(m.issuePlanLink).toHaveBeenCalledWith(DB, "org-a", ID, expect.any(Date), "email");
    expect(email.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "kim@org-a.test", url: expect.stringMatching(/\/p\/t{43}$/) }));
    const copied = await sendPlanLinkAction(ID, "copy");
    expect(copied.url).toMatch(/\/p\/t{43}$/);
    expect(email.sendEmail).toHaveBeenCalledTimes(1);

    vi.mocked(demo.isDemo).mockReturnValue(true);
    m.issuePlanLink.mockClear();
    expect((await sendPlanLinkAction(ID, "email")).error).toMatch(/turned off in the demo/);
    expect(m.issuePlanLink).not.toHaveBeenCalled();
    expect((await sendPlanLinkAction(ID, "copy")).url).toBeTruthy();
    vi.mocked(demo.isDemo).mockReturnValue(false);

    m.issuePlanLink.mockResolvedValue({ ok: false, reason: "closed" });
    expect((await sendPlanLinkAction(ID, "email")).error).toMatch(/closed/);
    expect((await sendPlanLinkAction("nope", "email")).error).toMatch(/no longer exists/);
  });

  it("add a practitioner's check-in note", async () => {
    m.addPractitionerNote.mockResolvedValue({ ok: true });
    expect(await addNoteAction(ID, {}, form({ text: " Good progress. " }))).toEqual({ message: "Note added." });
    expect(m.addPractitionerNote).toHaveBeenCalledWith(DB, "org-a", ID, "Good progress.");
    expect((await addNoteAction(ID, {}, form({ text: "  " }))).fieldErrors?.text).toBe("Write a note first.");
  });

  it("set the check-in rhythm", async () => {
    c.setCheckInRhythm.mockResolvedValue({ ok: true });
    expect(await setRhythmAction(ID, {}, form({ rhythm: "quarterly", orgId: "org-b" }))).toEqual({ message: "Check-in rhythm saved." });
    expect(c.setCheckInRhythm).toHaveBeenCalledWith(DB, "org-a", ID, "quarterly", today);
    expect(await setRhythmAction(ID, {}, form({ rhythm: "none" }))).toEqual({ message: "Check-in reminders are off." });
    expect((await setRhythmAction(ID, {}, form({ rhythm: "weekly" }))).error).toMatch(/how often/);
    c.setCheckInRhythm.mockResolvedValue({ ok: false, reason: "closed" });
    expect((await setRhythmAction(ID, {}, form({ rhythm: "monthly" }))).error).toMatch(/closed/);
  });

  it("record a check-in with a level for every goal on the form, and remove one", async () => {
    c.recordCheckIn.mockResolvedValue({ ok: true });
    const goals = [ID, OTHER_ID];
    const levels = { [`level-${ID}`]: "3", [`level-${OTHER_ID}`]: "4" };
    expect(await recordCheckInAction(ID, goals, {}, form({ heldOn: today, note: " Went well. ", ...levels }))).toEqual({ message: "Check-in recorded." });
    expect(c.recordCheckIn).toHaveBeenCalledWith(DB, "org-a", ID, { heldOn: today, note: "Went well.", levels: { [ID]: 3, [OTHER_ID]: 4 } }, today);

    c.recordCheckIn.mockClear();
    const missing = await recordCheckInAction(ID, goals, {}, form({ heldOn: today, note: "", [`level-${ID}`]: "3" }));
    expect(missing.fieldErrors?.levels).toMatch(/every goal/);
    const future = await recordCheckInAction(ID, goals, {}, form({ heldOn: "2999-01-01", note: "", ...levels }));
    expect(future.fieldErrors?.heldOn).toMatch(/later than today/);
    expect(future.values?.levels[ID]).toBe("3");
    expect(c.recordCheckIn).not.toHaveBeenCalled();

    c.recordCheckIn.mockResolvedValue({ ok: false, reason: "goals-changed" });
    expect((await recordCheckInAction(ID, goals, {}, form({ heldOn: today, note: "", ...levels }))).error).toMatch(/goals changed/);

    c.deleteCheckIn.mockResolvedValue({ ok: true });
    expect(await deleteCheckInAction(ID, OTHER_ID)).toEqual({});
    expect(c.deleteCheckIn).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID, today);
    expect((await deleteCheckInAction(ID, "nope")).error).toMatch(/no longer exists/);
  });

  it("suggest actions for a goal and add one, checked like any action", async () => {
    sg.suggestActions.mockResolvedValue({ ok: true, source: "list", actions: [{ text: "Coach one person", kind: "on_the_job" }] });
    expect(await suggestActionsAction(ID, OTHER_ID)).toEqual({ source: "list", actions: [{ text: "Coach one person", kind: "on_the_job" }], notice: undefined });
    expect(sg.suggestActions).toHaveBeenCalledWith(DB, "org-a", OTHER_ID);
    sg.suggestActions.mockResolvedValue({ ok: false, reason: "closed" });
    expect((await suggestActionsAction(ID, OTHER_ID)).error).toMatch(/closed/);
    expect((await suggestActionsAction(ID, "nope")).error).toMatch(/no longer exists/);

    m.addAction.mockResolvedValue({ ok: true });
    expect((await addSuggestedActionAction(ID, OTHER_ID, { text: " Coach  one person ", kind: "on_the_job" })).message).toMatch(/^Added/);
    expect(m.addAction).toHaveBeenCalledWith(DB, "org-a", OTHER_ID, { text: "Coach one person", kind: "on_the_job", dueOn: null, status: "not_started" });
    m.addAction.mockClear();
    expect((await addSuggestedActionAction(ID, OTHER_ID, { text: "x", kind: "holiday" as never })).error).toMatch(/can't be added/);
    expect((await addSuggestedActionAction(ID, OTHER_ID, { text: "x".repeat(301), kind: "learning" })).error).toMatch(/can't be added/);
    expect(m.addAction).not.toHaveBeenCalled();
  });
});

describe("nextStepSuggestionsAction", () => {
  const sf = vi.mocked(drafts.suggestForNextStep);

  it("needs a signed-in practitioner and real ids", async () => {
    signOut();
    await expectRedirect(nextStepSuggestionsAction(ID, OTHER_ID), "/sign-in");
    signIn();
    expect((await nextStepSuggestionsAction("nope", OTHER_ID)).error).toBeTruthy();
    expect(sf).not.toHaveBeenCalled();
  });

  it("returns ideas for the practitioner's organization, saving nothing", async () => {
    sf.mockResolvedValueOnce({ ok: true, source: "bundled", step: "Step", actions: [{ text: "Step", kind: "on_the_job" }] });
    expect(await nextStepSuggestionsAction(ID, OTHER_ID)).toEqual({ actions: [{ text: "Step", kind: "on_the_job" }], source: "bundled", notice: undefined });
    expect(sf).toHaveBeenCalledWith(DB, PRACTITIONER.orgId, ID, OTHER_ID);
    sf.mockResolvedValueOnce({ ok: false, reason: "not-found" });
    expect((await nextStepSuggestionsAction(ID, OTHER_ID)).error).toBeTruthy();
  });
});
