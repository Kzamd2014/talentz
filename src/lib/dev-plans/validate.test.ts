import { describe, expect, it } from "vitest";
import { parseDay, validateAction, validateGoal, validatePlan } from "./validate";

describe("development plan checks", () => {
  it("reads dates as yyyy-mm-dd that exist, or blank", () => {
    expect(parseDay("2027-03-31")).toBe("2027-03-31");
    expect(parseDay("  ")).toBeNull();
    expect(parseDay("2027-02-30")).toBeUndefined();
    expect(parseDay("31/03/2027")).toBeUndefined();
  });

  it("checks a plan's title and review date", () => {
    expect(validatePlan({ title: "  Growth   plan ", reviewOn: "2027-03-31" })).toEqual({
      ok: true,
      plan: { title: "Growth plan", reviewOn: "2027-03-31" },
    });
    expect(validatePlan({ title: "", reviewOn: "soon" })).toEqual({
      ok: false,
      errors: { title: "Give the plan a title.", reviewOn: "Enter the review date as a date, or leave it blank." },
    });
    expect(validatePlan({ title: "x".repeat(121) }).ok).toBe(false);
  });

  it("takes a goal's competency from the list or from the typed name, with whole levels 1 to 5", () => {
    expect(validateGoal({ competency: "Coaching", currentLevel: "2", targetLevel: "4", why: " Leads a new team. " })).toEqual({
      ok: true,
      goal: { competency: "Coaching", currentLevel: 2, targetLevel: 4, why: "Leads a new team." },
    });
    expect(validateGoal({ competency: "own", customCompetency: " Negotiation ", currentLevel: "3", targetLevel: "3" })).toMatchObject({
      ok: true,
      goal: { competency: "Negotiation" },
    });
    expect(validateGoal({ competency: "own", customCompetency: "", currentLevel: "0", targetLevel: "2.5" })).toEqual({
      ok: false,
      errors: {
        competency: "Choose a competency, or type your own.",
        currentLevel: "Choose where they are now, from 1 to 5.",
        targetLevel: "Choose the level to aim for, from 1 to 5.",
      },
    });
  });

  it("checks an action's text, kind, due date and status", () => {
    expect(validateAction({ text: "Shadow a senior lead", kind: "with_others", dueOn: "" })).toEqual({
      ok: true,
      action: { text: "Shadow a senior lead", kind: "with_others", dueOn: null, status: "not_started" },
    });
    expect(validateAction({ text: "", kind: "reading", dueOn: "x", status: "late" })).toEqual({
      ok: false,
      errors: {
        text: "Say what the action is.",
        kind: "Choose what kind of action this is.",
        status: "Choose a status.",
        dueOn: "Enter the due date as a date, or leave it blank.",
      },
    });
  });
});
