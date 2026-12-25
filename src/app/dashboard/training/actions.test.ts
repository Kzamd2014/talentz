import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordActivity } from "@/lib/data/activity";
import * as training from "@/lib/data/training";
import { DB, expectRedirect, form, ID, mockedFns, OTHER_ID, PRACTITIONER, signIn, signOut } from "@/test/actions";
import { createTrainingAction, deleteTrainingAction, setUpSurveyAction, updateTrainingAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/training", () => ({ createTraining: vi.fn(), updateTraining: vi.fn(), deleteTraining: vi.fn(), setUpSurvey: vi.fn() }));

const m = vi.mocked(training);
const details = () => form({ name: "Basics", goal: "", startsOn: "2027-01-10", endsOn: "2027-01-12", followUpDays: "60", orgId: "org-b" });
const parsed = { name: "Basics", goal: null, startsOn: "2027-01-10", endsOn: "2027-01-12", followUpDays: 60 };

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("training actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    for (const call of [createTrainingAction({}, details()), updateTrainingAction(ID, {}, details()), deleteTrainingAction(ID), setUpSurveyAction(ID, "before")])
      await expectRedirect(call, "/sign-in");
    for (const fn of mockedFns(training)) expect(fn).not.toHaveBeenCalled();
  });

  it("add and change a program in the practitioner's organization", async () => {
    m.createTraining.mockResolvedValue(ID);
    await expectRedirect(createTrainingAction({}, details()), `/dashboard/training/${ID}`);
    expect(m.createTraining).toHaveBeenCalledWith(DB, "org-a", parsed);
    expect((await createTrainingAction({}, form({ name: "" }))).fieldErrors?.name).toBe("Give the program a name.");

    m.updateTraining.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expectRedirect(updateTrainingAction(ID, {}, details()), `/dashboard/training/${ID}`);
    expect(m.updateTraining).toHaveBeenCalledWith(DB, "org-a", ID, parsed);
    expect((await updateTrainingAction(ID, {}, details())).error).toContain("no longer exists");
    expect((await updateTrainingAction("nope", {}, details())).error).toContain("no longer exists");
  });

  it("delete a program", async () => {
    m.deleteTraining.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expectRedirect(deleteTrainingAction(ID), "/dashboard/training");
    expect(m.deleteTraining).toHaveBeenCalledWith(DB, "org-a", ID);
    expect((await deleteTrainingAction(ID)).error).toContain("no longer exists");
  });

  it("set up a survey, record it and open its questions", async () => {
    m.setUpSurvey.mockResolvedValueOnce({ ok: true, assessmentId: OTHER_ID }).mockResolvedValueOnce({ ok: false, reason: "Not yet." });
    await expectRedirect(setUpSurveyAction(ID, "after"), `/dashboard/assessments/${OTHER_ID}/questions`);
    expect(m.setUpSurvey).toHaveBeenCalledWith(DB, "org-a", ID, "after");
    expect(recordActivity).toHaveBeenCalledWith(DB, PRACTITIONER, "assessment_created", { assessmentId: OTHER_ID });
    expect(await setUpSurveyAction(ID, "after")).toEqual({ error: "Not yet." });
    expect((await setUpSurveyAction(ID, "beforeId")).error).toBeTruthy();
    expect(m.setUpSurvey).toHaveBeenCalledTimes(2);
  });
});
