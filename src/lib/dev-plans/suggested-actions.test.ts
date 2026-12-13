import { describe, expect, it } from "vitest";
import { leadershipCompetencies } from "@/templates/leadership";
import { bundledSuggestions, generalActions, SUGGESTED_ACTIONS } from "./suggested-actions";
import { ACTION_KINDS, PLAN_LIMITS } from "./validate";

describe("the bundled suggested actions", () => {
  it("cover every competency in the bundled leadership set, with all three kinds", () => {
    const names = leadershipCompetencies.content.competencies.map((c) => c.name);
    expect(Object.keys(SUGGESTED_ACTIONS).sort()).toEqual([...names].sort());
    for (const [name, actions] of Object.entries(SUGGESTED_ACTIONS)) {
      expect(actions.length, name).toBe(5);
      expect(new Set(actions.map((a) => a.kind)), name).toEqual(new Set(ACTION_KINDS));
      for (const a of actions) {
        expect(a.text.length).toBeLessThanOrEqual(PLAN_LIMITS.action);
        expect(a.text).not.toMatch(/\.$/);
      }
    }
  });

  it("match a competency whatever its case or spacing, and fall back to general actions", () => {
    expect(bundledSuggestions("  developing   PEOPLE ")).toBe(SUGGESTED_ACTIONS["Developing people"]);
    const general = bundledSuggestions("Negotiation");
    expect(general).toEqual(generalActions("Negotiation"));
    expect(general.every((a) => a.text.includes("“Negotiation”"))).toBe(true);
  });
});
