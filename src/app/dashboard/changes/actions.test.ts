import { beforeEach, describe, expect, it, vi } from "vitest";
import * as changes from "@/lib/data/changes";
import { DB, expectRedirect, form, ID, mockedFns, OTHER_ID, signIn, signOut } from "@/test/actions";
import {
  attachAssessmentAction,
  createChangeAction,
  deleteChangeAction,
  detachAssessmentAction,
  setRoundLabelAction,
  updateChangeAction,
} from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/changes", () => ({
  createChange: vi.fn(),
  updateChange: vi.fn(),
  deleteChange: vi.fn(),
  attachAssessment: vi.fn(),
  setRoundLabel: vi.fn(),
  detachAssessment: vi.fn(),
}));

const m = vi.mocked(changes);
const details = () => form({ name: " New  CRM ", description: "", startDate: "2027-01-10", goLiveDate: "2027-04-01", orgId: "org-b" });
const parsed = { name: "New CRM", description: null, startDate: "2027-01-10", goLiveDate: "2027-04-01" };

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("change actions", () => {
  it("need a signed-in practitioner and touch nothing otherwise", async () => {
    signOut();
    for (const call of [
      createChangeAction({}, details()),
      updateChangeAction(ID, {}, details()),
      deleteChangeAction(ID),
      attachAssessmentAction(ID, {}, form({ assessment: OTHER_ID })),
      setRoundLabelAction(ID, OTHER_ID, "Baseline"),
      detachAssessmentAction(ID, OTHER_ID),
    ]) {
      await expectRedirect(call, "/sign-in");
    }
    for (const fn of mockedFns(changes)) expect(fn).not.toHaveBeenCalled();
  });

  it("create a change in the practitioner's organization and open its timeline", async () => {
    m.createChange.mockResolvedValue(ID);
    await expectRedirect(createChangeAction({}, details()), `/dashboard/changes/${ID}`);
    expect(m.createChange).toHaveBeenCalledWith(DB, "org-a", parsed);
    expect(await createChangeAction({}, form({ name: "", startDate: "", description: "Keep this" }))).toMatchObject({
      errors: ["Give the change a name.", "Enter the date the change starts."],
      fieldErrors: { name: "Give the change a name.", startDate: "Enter the date the change starts." },
      values: { description: "Keep this" },
    });
    expect(m.createChange).toHaveBeenCalledTimes(1);
  });

  it("edit and delete only within the organization", async () => {
    m.updateChange.mockResolvedValue(true);
    await expectRedirect(updateChangeAction(ID, {}, details()), `/dashboard/changes/${ID}`);
    expect(m.updateChange).toHaveBeenCalledWith(DB, "org-a", ID, parsed);
    m.updateChange.mockResolvedValue(false);
    expect(await updateChangeAction(ID, {}, details())).toMatchObject({ errors: ["This change no longer exists."] });

    m.deleteChange.mockResolvedValue(true);
    await expectRedirect(deleteChangeAction(ID), "/dashboard");
    expect(m.deleteChange).toHaveBeenCalledWith(DB, "org-a", ID);
    m.deleteChange.mockResolvedValue(false);
    expect(await deleteChangeAction(ID)).toEqual({ error: "This change no longer exists." });
  });

  it("attach, label and detach assessments within the organization", async () => {
    m.attachAssessment.mockResolvedValue(true);
    m.setRoundLabel.mockResolvedValue(true);
    m.detachAssessment.mockResolvedValue(true);
    expect(await attachAssessmentAction(ID, {}, form({ assessment: OTHER_ID, roundLabel: " Baseline " }))).toEqual({ ok: true });
    expect(m.attachAssessment).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID, "Baseline");
    expect(await setRoundLabelAction(ID, OTHER_ID, "")).toEqual({ ok: true });
    expect(m.setRoundLabel).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID, null);
    expect(await detachAssessmentAction(ID, OTHER_ID)).toEqual({ ok: true });
    expect(m.detachAssessment).toHaveBeenCalledWith(DB, "org-a", ID, OTHER_ID);

    m.attachAssessment.mockResolvedValue(false);
    expect((await attachAssessmentAction(ID, {}, form({ assessment: OTHER_ID }))).error).toMatch(/no longer exists/);
  });

  it("refuse bad ids and labels without touching anything", async () => {
    expect(await attachAssessmentAction(ID, {}, form({ assessment: "" }))).toEqual({ error: "Choose an assessment to add.", field: "assessment" });
    expect((await attachAssessmentAction(ID, {}, form({ assessment: OTHER_ID, roundLabel: "x".repeat(61) }))).error).toMatch(/short/);
    expect((await setRoundLabelAction("x", OTHER_ID, "a")).error).toBeTruthy();
    expect((await detachAssessmentAction(ID, "x")).error).toBeTruthy();
    expect((await updateChangeAction("x", {}, details())).errors).toBeTruthy();
    expect((await deleteChangeAction("x")).error).toBeTruthy();
    for (const fn of mockedFns(changes)) expect(fn).not.toHaveBeenCalled();
  });
});
