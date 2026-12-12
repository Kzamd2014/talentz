import { describe, expect, it } from "vitest";
import { type ChangePlanInputs, draftChangePlan, validateChangePlan } from "./plan";

const inputs = (over: Partial<ChangePlanInputs> = {}): ChangePlanInputs => ({
  goLiveDate: "2027-02-01",
  readiness: {
    round: "Baseline",
    dimensions: [
      { name: "Capacity", score: 2.4, target: 3.5 },
      { name: "Ability and support", score: 2.6, target: 4 },
      { name: "Understanding why", score: 3.2, target: 4 },
      { name: "Leadership backing", score: 4.2, target: 4 },
      { name: "Belief in the change", score: 3.1, target: 4 },
    ],
    themes: [
      { name: "Training", count: 4 },
      { name: "Other comments", count: 9 },
      { name: "Workload", count: 3 },
      { name: "Phones", count: 1 },
    ],
  },
  suggestions: new Map([["Capacity", ["Pause lower-priority work."]]]),
  stakeholders: [
    { name: "Sales director", group: "Sales", influence: 5, support: 2, action: "Meet before quarter-end", actionOwner: "Change lead" },
    { name: "Finance lead", group: null, influence: 4, support: 1, action: null, actionOwner: null },
    { name: "IT desk", group: "IT", influence: 2, support: 1, action: null, actionOwner: null },
    { name: "Head of Ops", group: "Ops", influence: 5, support: 4, action: null, actionOwner: null },
  ],
  adoption: [
    { name: "Teams using the rota", unit: "%", target: 80, latest: 41 },
    { name: "Logins", unit: null, target: 100, latest: 120 },
    { name: "Swaps", unit: null, target: null, latest: 5 },
  ],
  ...over,
});

describe("draftChangePlan", () => {
  it("builds actions by stage from readiness, stakeholders, themes and adoption", () => {
    const { items } = draftChangePlan(inputs());
    expect(items.map((i) => [i.stage, i.title])).toEqual([
      ["prepare", "Strengthen capacity"],
      ["prepare", "Strengthen ability and support"],
      ["prepare", "Strengthen belief in the change"],
      ["prepare", "Win support from Sales director"],
      ["prepare", "Win support from Finance lead"],
      ["launch", "Respond to comments about training"],
      ["launch", "Respond to comments about workload"],
      ["launch", "Brief managers before their teams"],
      ["sustain", "Lift teams using the rota"],
      ["sustain", "Run a readiness round after go-live"],
    ]);
    expect(items[0].detail).toBe("Capacity scored 2.40 against a target of 3.50 in the Baseline round. Ideas: Pause lower-priority work.");
    expect(items[3]).toMatchObject({ detail: "Very high influence, currently doubtful. Planned: Meet before quarter-end", owner: "Change lead" });
    expect(items[7].due).toBe("Before Feb 1, 2027");
    expect(items[8].detail).toContain("41% against a target of 80%");
  });

  it("still gives a useful plan with nothing measured yet", () => {
    const { items } = draftChangePlan(inputs({ readiness: null, stakeholders: [], adoption: [], goLiveDate: null }));
    expect(items.map((i) => i.title)).toEqual(["Brief managers before their teams", "Run a readiness round after go-live"]);
    expect(items[0].due).toBeUndefined();
  });
});

describe("validateChangePlan", () => {
  it("keeps items in stage order and drops what it doesn't expect", () => {
    const result = validateChangePlan({
      items: [
        { stage: "sustain", title: " Measure again ", extra: "x" },
        { stage: "prepare", title: "Brief", detail: "", owner: " Kim ", due: "March" },
      ],
    });
    expect(result).toEqual({
      ok: true,
      plan: {
        items: [
          { stage: "prepare", title: "Brief", owner: "Kim", due: "March" },
          { stage: "sustain", title: "Measure again" },
        ],
      },
    });
  });

  it("refuses missing stages or titles and oversized plans", () => {
    expect(validateChangePlan({ items: [{ stage: "later", title: "x" }] })).toEqual({ ok: false, error: "Action 1 needs a stage." });
    expect(validateChangePlan({ items: [{ stage: "prepare", title: "a" }, { stage: "launch", title: "b" }, { stage: "launch", title: " " }] })).toEqual({
      ok: false,
      error: "Launch action 2 needs a title.",
    });
    expect(validateChangePlan({ items: Array(31).fill({ stage: "launch", title: "x" }) }).ok).toBe(false);
    expect(validateChangePlan("nope").ok).toBe(false);
  });
});
