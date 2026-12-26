import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as assessments from "@/lib/data/assessments";
import * as builder from "@/lib/data/builder";
import * as sample from "@/lib/data/sample-survey";
import * as changes from "@/lib/data/changes";
import { DB, expectRedirect, form, ID, mockedFns, signIn, signOut } from "@/test/actions";
import { addSampleAction, createAssessmentAction, deleteDraftAction, removeSampleAction, saveDraftAction } from "./actions";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/assessments", () => ({ deleteDraftAssessment: vi.fn() }));
vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("@/lib/data/sample-survey", () => ({ addSampleSurvey: vi.fn(), removeSampleSurvey: vi.fn() }));
vi.mock("@/lib/data/changes", () => ({ attachAssessment: vi.fn() }));
vi.mock("@/lib/data/builder", () => ({ createAssessment: vi.fn(), saveDraft: vi.fn() }));

const createAssessment = vi.mocked(builder.createAssessment);
const saveDraft = vi.mocked(builder.saveDraft);

const draft = () =>
  JSON.stringify({
    name: "Ops pulse",
    competencies: [{ id: randomUUID(), name: "Clarity", description: "", targetLevel: 4, items: [{ id: randomUUID(), text: "Clear.", allowDontKnow: true }] }],
    commentQuestions: [],
  });

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("assessment builder actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    await expectRedirect(createAssessmentAction({}, form({ name: "X", source: "blank" })), "/sign-in");
    await expectRedirect(saveDraftAction(ID, draft()), "/sign-in");
    for (const fn of mockedFns(builder)) expect(fn).not.toHaveBeenCalled();
  });

  it("create a draft in the practitioner's own organization and open its questions", async () => {
    createAssessment.mockResolvedValue(ID);
    await expectRedirect(
      createAssessmentAction({}, form({ name: "  Ops   pulse ", source: "blank", orgId: "org-b" })),
      `/dashboard/assessments/${ID}/questions`,
    );
    expect(createAssessment).toHaveBeenCalledWith(DB, "org-a", null, "Ops pulse");
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a", userId: "user-a" }), "assessment_created", { assessmentId: ID });
  });

  it("can create a draft for a change, with a label", async () => {
    createAssessment.mockResolvedValue(ID);
    const changeId = "1f0c2a52-6a7e-4d2c-9c39-3b8c1e1f0a33";
    await expectRedirect(
      createAssessmentAction({}, form({ name: "Ops", source: "blank", change: changeId, roundLabel: "Baseline" })),
      `/dashboard/assessments/${ID}/questions`,
    );
    expect(changes.attachAssessment).toHaveBeenCalledWith(DB, "org-a", changeId, ID, "Baseline");
    expect(await createAssessmentAction({}, form({ name: "Ops", source: "blank", change: "nope" }))).toEqual({ error: "That change no longer exists." });
    expect(createAssessment).toHaveBeenCalledTimes(1);
  });

  it("check the name and template before creating", async () => {
    expect(await createAssessmentAction({}, form({ name: "", source: "blank" }))).toEqual({ error: "Give the assessment a name." });
    expect(await createAssessmentAction({}, form({ name: "Ops", source: "" }))).toEqual({ error: "Choose a template, or start blank." });
    expect(await createAssessmentAction({}, form({ name: "Ops", source: "not-a-uuid" }))).toMatchObject({ error: expect.any(String) });
    createAssessment.mockResolvedValue(null);
    expect(await createAssessmentAction({}, form({ name: "Ops", source: ID }))).toEqual({ error: "That template isn't available. Choose another." });
    expect(createAssessment).toHaveBeenCalledTimes(1);
  });

  it("save a checked draft, scoped to the organization", async () => {
    saveDraft.mockResolvedValue("saved");
    const result = await saveDraftAction(ID, draft());
    expect(result).toMatchObject({ ok: true });
    expect(saveDraft).toHaveBeenCalledWith(DB, "org-a", ID, expect.objectContaining({ name: "Ops pulse" }));

    saveDraft.mockResolvedValue("not-found");
    expect(await saveDraftAction(ID, draft())).toEqual({ errors: ["This assessment no longer exists."] });
    saveDraft.mockResolvedValue("not-draft");
    expect((await saveDraftAction(ID, draft())).errors?.[0]).toMatch(/no longer a draft/);
  });

  it("refuse bad ids and bad drafts without saving", async () => {
    expect(await saveDraftAction("../other", draft())).toEqual({ errors: ["This assessment no longer exists."] });
    expect((await saveDraftAction(ID, "{not json")).errors).toHaveLength(1);
    expect((await saveDraftAction(ID, JSON.stringify({ name: "" }))).errors?.length).toBeGreaterThan(0);
    expect(saveDraft).not.toHaveBeenCalled();
  });
});

describe("deleting a draft", () => {
  const remove = vi.mocked(assessments.deleteDraftAssessment);

  it("needs a signed-in practitioner and a real id", async () => {
    expect((await deleteDraftAction("nope")).error).toContain("no longer a draft");
    signOut();
    await expectRedirect(deleteDraftAction(ID), "/sign-in");
    expect(remove).not.toHaveBeenCalled();
  });

  it("deletes in the practitioner's own organization and goes back to the right list", async () => {
    remove.mockResolvedValueOnce({ name: "Mistake", kind: "survey" });
    await expectRedirect(deleteDraftAction(ID), "/dashboard/assessments");
    expect(remove).toHaveBeenCalledWith(DB, "org-a", ID);
    expect(activity.recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "assessment_deleted", { text: "Mistake" });
    remove.mockResolvedValueOnce({ name: "360", kind: "feedback_360" });
    await expectRedirect(deleteDraftAction(ID), "/dashboard/feedback");
    remove.mockResolvedValueOnce(null);
    expect((await deleteDraftAction(ID)).error).toContain("can't be deleted");
  });
});

describe("the sample survey", () => {
  const add = vi.mocked(sample.addSampleSurvey);
  const remove = vi.mocked(sample.removeSampleSurvey);

  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(addSampleAction(), "/sign-in");
    await expectRedirect(removeSampleAction(), "/sign-in");
    expect(add).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("is added to and removed from the practitioner's own organization", async () => {
    add.mockResolvedValueOnce(ID);
    await expectRedirect(addSampleAction(), `/dashboard/assessments/${ID}/results`);
    expect(add).toHaveBeenCalledWith(DB, "org-a");
    remove.mockResolvedValueOnce(true);
    expect(await removeSampleAction()).toEqual({});
    expect(remove).toHaveBeenCalledWith(DB, "org-a");
  });

  it("says so when there is nothing to add or remove", async () => {
    add.mockResolvedValueOnce(null);
    expect((await addSampleAction()).error).toContain("already has surveys");
    remove.mockResolvedValueOnce(false);
    expect((await removeSampleAction()).error).toContain("couldn't be removed");
  });
});
