import { describe, expect, it } from "vitest";
import { trainingProgramSurvey } from "@/templates/training";
import { contentFor, dueOn, isStage, setUpBlock, surveyName, validateTraining } from "./stages";

const input = { name: " First-time  managers ", goal: "", startsOn: "2027-01-10", endsOn: "2027-01-12", followUpDays: "60" };
const none = { before: null, after: null, later: null, managers: null };
const names = (c: ReturnType<typeof contentFor>) => c.competencies.map((x) => x.name);

describe("program details", () => {
  it("are tidied and checked", () => {
    expect(validateTraining(input)).toEqual({
      ok: true,
      training: { name: "First-time managers", goal: null, startsOn: "2027-01-10", endsOn: "2027-01-12", followUpDays: 60 },
    });
    expect(validateTraining({ name: "", goal: 4, startsOn: "2027-02-30", endsOn: "", followUpDays: "6" })).toMatchObject({
      ok: false,
      fieldErrors: { name: expect.any(String), startsOn: expect.any(String), endsOn: expect.any(String), followUpDays: expect.any(String) },
    });
    expect(validateTraining({ ...input, endsOn: "2027-01-09" })).toMatchObject({ fieldErrors: { endsOn: "The end date can't be before the start date." } });
    for (const followUpDays of ["366", "1e2", "-60", "60.5", null]) expect(validateTraining({ ...input, followUpDays }).ok).toBe(false);
  });

  it("give each survey a date and a name", () => {
    const p = { startsOn: "2027-01-10", endsOn: "2027-01-12", followUpDays: 60 };
    expect([dueOn("before", p), dueOn("after", p), dueOn("later", p), dueOn("managers", p)]).toEqual(["2027-01-10", "2027-01-12", "2027-03-13", "2027-03-13"]);
    expect(surveyName("before", "Basics")).toBe("Basics: before the program");
    expect([isStage("later"), isStage("beforeId"), isStage(null)]).toEqual([true, false, false]);
  });
});

describe("what each survey asks", () => {
  const before = contentFor("before", null);

  it("asks about using it at work before and later, but not right after", () => {
    expect(names(before)).toEqual(["Knowing how", "Confidence", "Using it at work", "Support to use it"]);
    expect(names(contentFor("after", before))).toEqual(["Knowing how", "Confidence", "Support to use it", "The program itself"]);
    expect(names(contentFor("later", before))).toEqual(names(before));
  });

  it("keeps the practitioner's own wording and sections", () => {
    const edited = { ...before, competencies: [{ name: "Ladder safety", items: [{ text: "I check a ladder before I climb it." }] }] };
    expect(contentFor("after", edited).competencies[0]).toEqual(edited.competencies[0]);
    expect(names(contentFor("later", edited))).toEqual(["Ladder safety"]);
  });

  it("without a survey before, the later one copies the one right after and adds using it at work", () => {
    const after = contentFor("after", null);
    expect(names(contentFor("later", after))).toEqual(["Knowing how", "Confidence", "Support to use it", "Using it at work"]);
  });

  it("never changes the bundled template", () => {
    expect(trainingProgramSurvey.content.competencies).toHaveLength(4);
  });
});

describe("when a survey can be set up", () => {
  const draft = { status: "draft" } as const;
  const open = { status: "open" } as const;
  it("waits until the earlier survey's questions are fixed", () => {
    expect(setUpBlock("before", none)).toBeNull();
    expect(setUpBlock("after", { ...none, before: draft })).toContain("Open the “before” survey first");
    expect(setUpBlock("after", { ...none, before: open })).toBeNull();
    expect(setUpBlock("after", none)).toBeNull();
    expect(setUpBlock("later", { ...none, after: draft })).toContain("Open the “right after” survey first");
    expect(setUpBlock("later", { ...none, before: open, after: draft })).toBeNull();
    expect(setUpBlock("managers", none)).toBeNull();
  });
  it("won't make a second one, or an earlier one afterwards", () => {
    expect(setUpBlock("before", { ...none, before: draft })).toContain("already set up");
    expect(setUpBlock("before", { ...none, after: open })).toContain("too late");
    expect(setUpBlock("after", { ...none, later: open })).toContain("already set up");
  });
});
